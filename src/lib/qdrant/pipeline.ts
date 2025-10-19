/**
 * Main Ingestion Pipeline Orchestrator
 * 
 * This module provides the main orchestration layer for document ingestion into Qdrant.
 * It combines chunking, embedding, and indexing into a cohesive pipeline with proper
 * error handling, progress tracking, and performance optimization.
 * 
 * Features:
 * - Document and batch processing with configurable parallelism
 * - Update strategy: delete existing + insert new chunks
 * - Comprehensive error handling and recovery
 * - Real-time progress tracking and metrics
 * - Memory-efficient processing for large document sets
 * - Integration with all Qdrant system components
 */

import { 
  DocumentMetadata, 
  SearchOptions, 
  SearchResult,
  IngestionMetrics,
  QdrantHealth,
  CollectionStats 
} from './types';
import { QdrantManager, getQdrantManager } from './manager';
import { chunkByHeaders, validateChunks } from './chunker';
import { getQdrantConfig, QdrantConfig } from './config';
import { 
  logger,
  logSystemEvent,
  logDocumentStart,
  logDocumentCompleted,
  logDocumentError,
  getMetrics,
  saveMetrics 
} from './logger';

/**
 * Result of processing a single document
 */
export interface ProcessingResult {
  /** Whether the processing succeeded */
  success: boolean;
  /** Document ID that was processed */
  documentId: string;
  /** Number of chunks created from the document */
  chunksCreated: number;
  /** Processing time in milliseconds */
  processingTime: number;
  /** Error message if processing failed */
  error?: string;
}

/**
 * Result of processing multiple documents in batch
 */
export interface BatchProcessingResult {
  /** Total number of documents submitted for processing */
  totalDocuments: number;
  /** Number of documents successfully processed */
  successfulDocuments: number;
  /** Number of documents that failed processing */
  failedDocuments: number;
  /** Total number of chunks created across all documents */
  totalChunks: number;
  /** Errors encountered during processing */
  errors: Array<{documentId: string, error: string}>;
  /** Total processing time in milliseconds */
  processingTime: number;
}

/**
 * Statistics about the ingestion pipeline
 */
export interface PipelineStats {
  /** Whether the pipeline is initialized */
  isInitialized: boolean;
  /** Qdrant connection health */
  qdrantHealth: QdrantHealth;
  /** Collection statistics */
  collectionStats?: CollectionStats;
  /** Current ingestion metrics */
  metrics: IngestionMetrics;
  /** Pipeline configuration summary */
  config: {
    collectionName: string;
    denseModel: string;
    sparseModel: string;
    chunkSize: number;
    batchSize: number;
  };
}

/**
 * Configuration options for pipeline operations
 */
export interface PipelineOptions {
  /** Maximum number of documents to process in parallel */
  maxConcurrency?: number;
  /** Batch size for chunk operations */
  chunkBatchSize?: number;
  /** Whether to validate chunks before processing */
  validateChunks?: boolean;
  /** Whether to recreate the collection */
  recreateCollection?: boolean;
}

/**
 * Main Ingestion Pipeline - orchestrates the entire document ingestion process
 */
export class IngestionPipeline {
  private manager: QdrantManager;
  private config: QdrantConfig;
  private isInitialized = false;
  private defaultOptions: Required<PipelineOptions>;

  constructor(options: PipelineOptions = {}) {
    this.config = getQdrantConfig();
    this.manager = getQdrantManager();
    this.defaultOptions = {
      maxConcurrency: 3,
      chunkBatchSize: this.config.batch.size,
      validateChunks: true,
      recreateCollection: false,
    };

    // Apply user options
    Object.assign(this.defaultOptions, options);
  }

  /**
   * Initialize the pipeline and prepare all components
   * 
   * @param recreateCollection - Whether to recreate the Qdrant collection
   */
  async initialize(recreateCollection?: boolean): Promise<void> {
    if (this.isInitialized && !recreateCollection) return;

    const startTime = Date.now();
    
    try {
      // Try to log initialization start
      this.safeLogEvent('pipeline_initialization_started', {
        recreateCollection: recreateCollection || this.defaultOptions.recreateCollection,
        config: {
          collectionName: this.config.collectionName,
          denseModel: this.config.models.dense.name,
          sparseModel: this.config.models.sparse.name,
          chunkSize: this.config.chunking.chunkSize,
          batchSize: this.config.batch.size,
        }
      });

      // Try to initialize logger, but don't fail if it doesn't work
      try {
        await logger.initialize();
      } catch (loggerError) {
        console.warn('Logger initialization failed, continuing with in-memory logging:', loggerError);
      }

      // Initialize Qdrant manager (this is critical)
      await this.manager.initialize();

      // Create or recreate collection if needed
      const shouldRecreate = recreateCollection || this.defaultOptions.recreateCollection;
      if (shouldRecreate || !await this.manager.collectionExists()) {
        await this.manager.createCollection(shouldRecreate);
      }

      // Verify collection is ready
      const collectionInfo = await this.manager.getCollectionInfo();
      this.safeLogEvent('collection_verified', {
        vectorsCount: collectionInfo.vectors_count,
        indexedVectorsCount: collectionInfo.indexed_vectors_count,
      });

      this.isInitialized = true;
      const duration = Date.now() - startTime;
      
      this.safeLogEvent('pipeline_initialization_completed', {
        duration,
        collectionName: this.config.collectionName,
      });
    } catch (error) {
      this.safeLogEvent('pipeline_initialization_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        duration: Date.now() - startTime,
      });
      throw new Error(`Pipeline initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Safe logging that doesn't throw errors if logger fails
   */
  private safeLogEvent(event: string, data: Record<string, unknown>): void {
    try {
      // Fire and forget - don't await to avoid blocking
      logSystemEvent(event, data).catch(err => {
        console.warn(`Pipeline: Failed to log event ${event}:`, err.message);
      });
    } catch (error) {
      console.warn(`Pipeline: Failed to log event ${event}:`, error);
    }
  }

  /**
   * Process a single document through the ingestion pipeline
   * 
   * @param markdownText - The markdown content to process
   * @param metadata - Document metadata
   * @param updateMode - Whether to update existing document (delete + insert)
   * @returns Processing result with statistics
   */
  async processDocument(
    markdownText: string,
    metadata: DocumentMetadata,
    updateMode: boolean = false
  ): Promise<ProcessingResult> {
    if (!this.isInitialized) {
      await this.initialize();
    }

    const startTime = Date.now();
    const documentId = metadata.id;
    
    try {
      await logDocumentStart(documentId, `Processing document: ${metadata.filename}`);

      // Step 1: Handle existing document if in update mode
      let existingChunksDeleted = 0;
      if (updateMode) {
        // Delete by filename to handle re-uploads of the same file
        existingChunksDeleted = await this.manager.deleteDocumentChunks(metadata.filename);
        if (existingChunksDeleted > 0) {
          await logSystemEvent('existing_chunks_deleted', {
            documentId,
            deletedCount: existingChunksDeleted,
          });
        }
      }

      // Step 2: Chunk the document
      const chunks = chunkByHeaders(markdownText, metadata);
      
      if (chunks.length === 0) {
        throw new Error('Document chunking produced no chunks');
      }

      await logSystemEvent('document_chunked', {
        documentId,
        chunksCreated: chunks.length,
        existingChunksDeleted,
      });

      // Step 3: Validate chunks if enabled
      if (this.defaultOptions.validateChunks) {
        const validation = validateChunks(chunks, this.config.chunking.maxChunkSize);
        if (!validation.isValid) {
          throw new Error(`Chunk validation failed: ${validation.issues.join(', ')}`);
        }
        
        if (validation.warnings.length > 0) {
          await logSystemEvent('chunk_validation_warnings', {
            documentId,
            warnings: validation.warnings,
          });
        }
      }

      // Step 4: Upsert chunks to Qdrant with embedding generation
      await this.manager.upsertChunks(chunks, this.defaultOptions.chunkBatchSize);

      const processingTime = Date.now() - startTime;
      await logDocumentCompleted(documentId, chunks.length, processingTime);

      return {
        success: true,
        documentId,
        chunksCreated: chunks.length,
        processingTime,
      };
    } catch (error) {
      const processingTime = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      
      await logDocumentError(documentId, error as Error, {
        operation: 'processDocument',
        processingTime,
        updateMode,
      });

      return {
        success: false,
        documentId,
        chunksCreated: 0,
        processingTime,
        error: errorMessage,
      };
    }
  }

  /**
   * Process multiple documents in batch with configurable parallelism
   * 
   * @param documents - Array of documents to process
   * @param updateMode - Whether to update existing documents
   * @param options - Processing options
   * @returns Batch processing results with detailed statistics
   */
  async processDocuments(
    documents: Array<{text: string, metadata: DocumentMetadata}>,
    updateMode: boolean = false,
    options: Partial<PipelineOptions> = {}
  ): Promise<BatchProcessingResult> {
    if (!this.isInitialized) {
      await this.initialize();
    }

    const startTime = Date.now();
    const maxConcurrency = options.maxConcurrency || this.defaultOptions.maxConcurrency;
    
    await logSystemEvent('batch_processing_started', {
      totalDocuments: documents.length,
      updateMode,
      maxConcurrency,
    });

    const results: ProcessingResult[] = [];
    const errors: Array<{documentId: string, error: string}> = [];
    let totalChunks = 0;

    try {
      // Process documents in parallel with controlled concurrency
      const processDocument = async (doc: {text: string, metadata: DocumentMetadata}) => {
        try {
          const result = await this.processDocument(doc.text, doc.metadata, updateMode);
          results.push(result);
          
          if (result.success) {
            totalChunks += result.chunksCreated;
          } else if (result.error) {
            errors.push({
              documentId: result.documentId,
              error: result.error
            });
          }

          // Log progress every 10 documents
          if (results.length % 10 === 0) {
            await logSystemEvent('batch_progress_update', {
              processed: results.length,
              total: documents.length,
              successful: results.filter(r => r.success).length,
              failed: errors.length,
              totalChunks,
            });
          }
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : 'Unknown error';
          errors.push({
            documentId: doc.metadata.id,
            error: errorMessage
          });
          
          await logDocumentError(doc.metadata.id, error as Error, {
            operation: 'batch_processDocument',
            batchIndex: documents.indexOf(doc),
          });
        }
      };

      // Execute with controlled concurrency
      const semaphore = new Array(maxConcurrency).fill(null);
      let documentIndex = 0;

      while (documentIndex < documents.length || semaphore.some(slot => slot !== null)) {
        // Find available slot
        const availableSlotIndex = semaphore.findIndex(slot => slot === null);
        
        if (availableSlotIndex !== -1 && documentIndex < documents.length) {
          // Start processing new document
          const doc = documents[documentIndex];
          documentIndex++;
          
          const processPromise = processDocument(doc).finally(() => {
            semaphore[availableSlotIndex] = null;
          });
          
          semaphore[availableSlotIndex] = processPromise;
        }

        // Wait for any slot to complete
        const activePromises = semaphore.filter(slot => slot !== null);
        if (activePromises.length > 0) {
          await Promise.race(activePromises);
        }

        // Small delay to prevent overwhelming the system
        if (documentIndex < documents.length) {
          await new Promise(resolve => setTimeout(resolve, 10));
        }
      }

      // Wait for all remaining processes to complete
      await Promise.all(semaphore.filter(slot => slot !== null));

      const processingTime = Date.now() - startTime;
      const successfulDocuments = results.filter(r => r.success).length;
      const failedDocuments = errors.length;

      await logSystemEvent('batch_processing_completed', {
        totalDocuments: documents.length,
        successfulDocuments,
        failedDocuments,
        totalChunks,
        processingTime,
        throughput: Math.round(successfulDocuments / (processingTime / 1000)),
      });

      return {
        totalDocuments: documents.length,
        successfulDocuments,
        failedDocuments,
        totalChunks,
        errors,
        processingTime,
      };
    } catch (error) {
      const processingTime = Date.now() - startTime;
      await logSystemEvent('batch_processing_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        processedCount: results.length,
        totalDocuments: documents.length,
        processingTime,
      });
      
      throw new Error(`Batch processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Search documents using hybrid search
   * 
   * @param query - Search query string
   * @param options - Search options and filters
   * @returns Array of search results
   */
  async searchDocuments(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    if (!this.isInitialized) {
      await this.initialize();
    }

    try {
      return await this.manager.hybridSearch(query, options);
    } catch (error) {
      await logSystemEvent('search_error', {
        query: query.substring(0, 100),
        error: error instanceof Error ? error.message : 'Unknown error',
        options,
      });
      throw error;
    }
  }

  /**
   * Delete all chunks for a specific document
   * 
   * @param documentId - Filename of the document to delete (not the hash ID)
   * @returns Number of chunks deleted
   */
  async deleteDocument(documentId: string): Promise<number> {
    if (!this.isInitialized) {
      await this.initialize();
    }

    try {
      // documentId here should be the filename for proper matching
      const deletedCount = await this.manager.deleteDocumentChunks(documentId);
      
      await logSystemEvent('document_deleted', {
        documentId,
        deletedChunks: deletedCount,
      });
      
      return deletedCount;
    } catch (error) {
      await logSystemEvent('document_deletion_failed', {
        documentId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Get comprehensive pipeline statistics
   * 
   * @returns Pipeline statistics including health and metrics
   */
  async getStats(): Promise<PipelineStats> {
    const qdrantHealth = await this.manager.getHealthInfo();
    let collectionStats: CollectionStats | undefined;
    
    try {
      if (this.isInitialized && qdrantHealth.collectionStatus === 'exists') {
        const collectionInfo = await this.manager.getCollectionInfo();
        collectionStats = {
          name: this.config.collectionName,
          totalVectors: Number(collectionInfo.vectors_count) || 0,
          storageSize: 0, // Not available from basic collection info
          indexStatus: 'ready',
          config: {
            vectorSize: this.config.models.dense.dimensions,
            distance: 'Cosine',
            hasPayload: true,
          },
          lastModified: new Date().toISOString(),
        };
      }
    } catch (error) {
      await logSystemEvent('stats_collection_error', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }

    const loggerMetrics = getMetrics();
    const metrics: IngestionMetrics = {
      documentsProcessed: loggerMetrics.documents_processed,
      chunksCreated: loggerMetrics.chunks_created,
      tokensProcessed: 0, // Not tracked by logger
      charactersProcessed: 0, // Not tracked by logger
      successfulIngestions: loggerMetrics.documents_processed,
      failedIngestions: loggerMetrics.errors,
      startTime: loggerMetrics.start_time,
      endTime: loggerMetrics.end_time,
      durationMs: loggerMetrics.processing_time_ms,
      avgTokensPerChunk: loggerMetrics.avg_chunk_size,
      errors: [], // Convert error count to empty array - detailed errors not tracked
    };

    return {
      isInitialized: this.isInitialized,
      qdrantHealth,
      collectionStats,
      metrics,
      config: {
        collectionName: this.config.collectionName,
        denseModel: this.config.models.dense.name,
        sparseModel: this.config.models.sparse.name,
        chunkSize: this.config.chunking.chunkSize,
        batchSize: this.config.batch.size,
      },
    };
  }

  /**
   * Gracefully shutdown the pipeline and save final metrics
   */
  async finalize(): Promise<void> {
    try {
      await logSystemEvent('pipeline_finalization_started');
      
      // Save final metrics
      const metricsPath = await saveMetrics();
      
      // Shutdown logger
      await logger.shutdown();
      
      await logSystemEvent('pipeline_finalized', {
        metricsPath,
      });
    } catch (error) {
      console.error('Error during pipeline finalization:', error);
      throw error;
    }
  }

  /**
   * Get the underlying QdrantManager instance for advanced operations
   */
  getManager(): QdrantManager {
    return this.manager;
  }

  /**
   * Check if the pipeline is ready for operations
   */
  isReady(): boolean {
    return this.isInitialized;
  }

  /**
   * Reset pipeline metrics (useful for testing or new ingestion sessions)
   */
  async resetMetrics(): Promise<void> {
    await logger.reset();
    await logSystemEvent('pipeline_metrics_reset');
  }
}

// Export convenience factory function
export function createIngestionPipeline(options: PipelineOptions = {}): IngestionPipeline {
  return new IngestionPipeline(options);
}

// Export default instance for easy usage
export const pipeline = new IngestionPipeline();

// Export convenience functions that use the default pipeline instance
export const initializePipeline = (recreateCollection?: boolean) => 
  pipeline.initialize(recreateCollection);

export const processDocument = (
  markdownText: string, 
  metadata: DocumentMetadata, 
  updateMode?: boolean
) => pipeline.processDocument(markdownText, metadata, updateMode);

export const processDocuments = (
  documents: Array<{text: string, metadata: DocumentMetadata}>, 
  updateMode?: boolean,
  options?: Partial<PipelineOptions>
) => pipeline.processDocuments(documents, updateMode, options);

export const searchDocuments = (query: string, options?: SearchOptions) => 
  pipeline.searchDocuments(query, options);

export const deleteDocument = (documentId: string) => 
  pipeline.deleteDocument(documentId);

export const getPipelineStats = () => pipeline.getStats();

export const finalizePipeline = () => pipeline.finalize();

// Export the main class as default
export default IngestionPipeline;