/**
 * Qdrant Manager with Hybrid Search Capabilities
 * 
 * This module provides comprehensive Qdrant Cloud operations with hybrid search capabilities.
 * It handles collection management, document operations, and hybrid search using dense and
 * sparse vectors with RRF (Reciprocal Rank Fusion) for optimal search results.
 */

import { 
  QdrantClient,
} from '@qdrant/js-client-rest';

import {
  QdrantChunk,
  SearchFilters,
  SearchOptions,
  SearchResult,
  QdrantHealth,
  DocumentMetadata,
  ChunkMetadata,
} from './types';

import { getQdrantConfig, QdrantConfig } from './config';
import { 
  logDocumentStart,
  logDocumentCompleted,
  logDocumentError,
  logSearchQuery,
  logSystemEvent,
  logBatchOperation,
} from './logger';

/**
 * QdrantManager - Core manager for all Qdrant Cloud operations
 * 
 * Features:
 * - Collection management with hybrid vectors (dense + sparse)
 * - Document operations with batch processing
 * - Hybrid search with RRF fusion
 * - Metadata filtering and search optimization
 * - Qdrant Cloud inference integration
 * - Comprehensive error handling and logging
 */
export class QdrantManager {
  private client: QdrantClient;
  private config: QdrantConfig;
  private isInitialized = false;

  constructor(config?: Partial<QdrantConfig>) {
    this.config = config ? { ...getQdrantConfig(), ...config } : getQdrantConfig();
    
    // Initialize Qdrant client with authentication
    this.client = new QdrantClient({
      url: this.config.url,
      apiKey: this.config.apiKey,
    });
  }

  /**
   * Initialize the manager and ensure collection exists
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      // Log initialization start (with error handling)
      this.safeLogEvent('qdrant_manager_initializing', {
        url: this.config.url,
        collectionName: this.config.collectionName,
      });

      // Test connection first - this is the critical check
      const health = await this.healthCheck();
      if (!health) {
        throw new Error('Qdrant health check failed during initialization');
      }

      // Mark as initialized early to prevent circular calls
      this.isInitialized = true;

      // Log successful initialization (with error handling)
      this.safeLogEvent('qdrant_manager_initialized', {
        collectionName: this.config.collectionName,
      });

    } catch (error) {
      this.isInitialized = false;
      
      // Log failure (with error handling) 
      this.safeLogEvent('qdrant_manager_initialization_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      
      throw error;
    }
  }

  /**
   * Safe logging that doesn't throw errors if logger fails
   */
  private safeLogEvent(event: string, data: Record<string, unknown>): void {
    try {
      // Fire and forget - don't await to avoid blocking
      logSystemEvent(event, data).catch(err => {
        console.warn(`Failed to log event ${event}:`, err.message);
      });
    } catch (error) {
      console.warn(`Failed to log event ${event}:`, error);
    }
  }

  /**
   * Get the Qdrant client instance
   */
  getClient(): QdrantClient {
    return this.client;
  }

  // Collection Management Methods

  /**
   * Check if the collection exists
   */
  async collectionExists(): Promise<boolean> {
    try {
      await this.client.getCollection(this.config.collectionName);
      return true;
    } catch {
      // Collection doesn't exist if we get a 404-like error
      return false;
    }
  }

  /**
   * Get collection information and statistics
   */
  async getCollectionInfo(): Promise<Record<string, unknown>> {
    try {
      const info = await this.client.getCollection(this.config.collectionName);
      await logSystemEvent('collection_info_retrieved', {
        collectionName: this.config.collectionName,
        vectorsCount: info.vectors_count,
        indexedVectorsCount: info.indexed_vectors_count,
      });
      return info;
    } catch (error) {
      await logSystemEvent('collection_info_error', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw new Error(`Failed to get collection info: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Create collection with hybrid vector configuration
   */
  async createCollection(recreate = false): Promise<void> {
    try {
      if (recreate && await this.collectionExists()) {
        await logSystemEvent('collection_deleting_for_recreate');
        await this.client.deleteCollection(this.config.collectionName);
      }

      // Create collection with correct hybrid vector configuration  
      const collectionConfig: Record<string, unknown> = {
        // Dense vectors configuration
        dense: {
          text: {
            size: this.config.models.dense.dimensions,
            distance: 'Cosine',
            on_disk: false
          },
        },
        // Sparse vectors configuration (separate property!)
        sparse: {
          text: {
            modifier: 'idf'
          }
        },
      };

      await this.client.createCollection(this.config.collectionName, collectionConfig);
      
      // Create payload indexes for efficient filtering (after collection creation)
      await this.createPayloadIndexes();
      
      await logSystemEvent('collection_created', {
        collectionName: this.config.collectionName,
        denseSize: this.config.models.dense.dimensions,
        sparseModifier: 'idf',
        recreated: recreate,
      });
    } catch (error) {
      await logSystemEvent('collection_creation_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        recreate,
      });
      throw new Error(`Failed to create collection: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Create payload indexes for efficient filtering
   */
  private async createPayloadIndexes(): Promise<void> {
    try {
      const indexes = [
        // Document metadata indexes
        { field: 'document_metadata.id', type: 'keyword' as const },
        { field: 'document_metadata.filename', type: 'keyword' as const },
        { field: 'document_metadata.documentType', type: 'keyword' as const },
        { field: 'document_metadata.materialTypes', type: 'keyword' as const },
        { field: 'document_metadata.year', type: 'integer' as const },
        { field: 'document_metadata.isCoreReference', type: 'bool' as const },
        
        // Chunk metadata indexes
        { field: 'chunk_metadata.source_file', type: 'keyword' as const },
        { field: 'chunk_metadata.section_title', type: 'keyword' as const },
      ];

      // Create indexes sequentially to avoid overwhelming the server
      for (const index of indexes) {
        try {
          await this.client.createPayloadIndex(this.config.collectionName, {
            field_name: index.field,
            field_schema: index.type,
          });
          
          this.safeLogEvent('payload_index_created', {
            field: index.field,
            type: index.type,
          });
        } catch (error) {
          // Log but don't fail if index creation fails (might already exist)
          this.safeLogEvent('payload_index_creation_skipped', {
            field: index.field,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
        }
        
        // Small delay between index creations
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    } catch (error) {
      this.safeLogEvent('payload_indexes_creation_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      // Don't throw error - indexes are optional for basic functionality
      console.warn('Failed to create payload indexes, search filtering may be less efficient:', error);
    }
  }

  // Document Operations Methods

  /**
   * Delete all chunks belonging to a specific document
   * @param documentId - Document filename (not hash ID) to identify chunks
   */
  async deleteDocumentChunks(documentId: string): Promise<number> {
    if (!this.isInitialized) await this.initialize();

    const startTime = Date.now();
    let deletedCount = 0;

    try {
      await logDocumentStart(documentId, `Deleting chunks for document: ${documentId}`);

      // Check if collection has any points first
      const collectionInfo = await this.getCollectionInfo();
      if (collectionInfo.points_count === 0) {
        // Collection is empty, no need to delete anything
        this.safeLogEvent('document_deletion_skipped_empty_collection', {
          documentId,
          collectionPointsCount: 0,
        });
        return 0;
      }

      // Create filter to find all chunks for this document by filename
      // Using filename ensures we delete all chunks from previous uploads of the same file
      // Note: documentId could be a hash or filename depending on caller
      const filter: Record<string, unknown> = {
        must: [
          {
            key: 'document_metadata.filename',
            match: { value: documentId },
          },
        ],
      };

      // Scroll through all matching points to collect IDs
      const pointIds: string[] = [];
      let offset: string | undefined;
      
      console.log(`🔍 Searching for chunks with filename: "${documentId}"`);
      
      do {
        const scrollResult: Record<string, unknown> = await this.client.scroll(this.config.collectionName, {
          filter,
          limit: 1000, // Process in batches of 1000
          offset,
          with_payload: true, // Get payload to debug
          with_vector: false,
        });

        if (scrollResult.points) {
          // Log first point for debugging
          if (pointIds.length === 0 && Array.isArray(scrollResult.points) && scrollResult.points.length > 0) {
            const firstPoint = scrollResult.points[0] as Record<string, unknown>;
            console.log(`📄 First matching chunk:`, {
              id: firstPoint.id,
              filename: ((firstPoint.payload as Record<string, unknown>)?.document_metadata as Record<string, unknown>)?.filename,
              sourceFile: ((firstPoint.payload as Record<string, unknown>)?.chunk_metadata as Record<string, unknown>)?.source_file,
            });
          }
          
          pointIds.push(...(scrollResult.points as Record<string, unknown>[]).map((point: Record<string, unknown>) => String(point.id)));
        }
        
        offset = scrollResult.next_page_offset as string | undefined;
      } while (offset);
      
      console.log(`🗑️  Found ${pointIds.length} chunks to delete for "${documentId}"`);

      // Delete points in batches to avoid overwhelming the server
      if (pointIds.length > 0) {
        const batchSize = Math.min(this.config.batch.size, 500); // Cap at 500 for deletes
        
        for (let i = 0; i < pointIds.length; i += batchSize) {
          const batchIds = pointIds.slice(i, i + batchSize);
          
          const deleteResult: Record<string, unknown> = await this.client.delete(this.config.collectionName, {
            points: batchIds,
          });

          if (deleteResult.status === 'completed') {
            deletedCount += batchIds.length;
          }

          await logBatchOperation(
            `delete_document_chunks_batch`,
            batchIds.length,
            Date.now() - startTime
          );
        }
      }

      const duration = Date.now() - startTime;
      await logDocumentCompleted(documentId, deletedCount, duration);
      
      // Check for orphaned chunks (chunks that might have different metadata)
      try {
        const collectionInfo = await this.getCollectionInfo();
        console.log(`📊 Total chunks in collection after deletion: ${collectionInfo.points_count}`);
      } catch (err) {
        console.warn('Failed to count total chunks:', err);
      }
      
      return deletedCount;
    } catch (error) {
      await logDocumentError(documentId, error as Error, {
        operation: 'deleteDocumentChunks',
        deletedCount,
      });
      throw new Error(`Failed to delete chunks for document ${documentId}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Count the number of chunks for a specific document
   */
  async countDocumentChunks(documentId: string): Promise<number> {
    if (!this.isInitialized) await this.initialize();

    try {
      const filter: Record<string, unknown> = {
        must: [
          {
            key: 'document_metadata.id',
            match: { value: documentId },
          },
        ],
      };

      const countResult: Record<string, unknown> = await this.client.count(this.config.collectionName, {
        filter,
        exact: false, // Use approximate count for better performance
      });

      return Number(countResult.count) || 0;
    } catch (error) {
      throw new Error(`Failed to count chunks for document ${documentId}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Upsert chunks with automatic embedding generation via Qdrant Cloud inference
   */
  async upsertChunks(chunks: QdrantChunk[], batchSize?: number): Promise<void> {
    if (!this.isInitialized) await this.initialize();
    
    const effectiveBatchSize = batchSize || this.config.batch.size;
    const startTime = Date.now();
    let processedCount = 0;

    try {
      await logSystemEvent('batch_upsert_started', {
        totalChunks: chunks.length,
        batchSize: effectiveBatchSize,
      });

      // Process chunks in batches
      for (let i = 0; i < chunks.length; i += effectiveBatchSize) {
        const batchChunks = chunks.slice(i, i + effectiveBatchSize);
        
        // Convert chunks to Qdrant points with inference
        const points: Record<string, unknown>[] = batchChunks.map(chunk => ({
          id: chunk.id,
          payload: {
            content: chunk.content,
            document_metadata: chunk.document_metadata,
            chunk_metadata: chunk.chunk_metadata,
          },
          // Use Qdrant Cloud inference for automatic embedding generation with named vectors
          vector: {
            dense: {
              text: chunk.content,
              model: this.config.models.dense.name, // e.g., "mxbai/embed-large-v1"
            },
            sparse: {
              text: chunk.content,
              model: this.config.models.sparse.name, // e.g., "qdrant/bm25"
            },
          },
        }));
        
        // Debug: Log first point structure for first batch only
        if (i === 0 && points.length > 0) {
          console.log('[Qdrant Debug] First point structure:', JSON.stringify({
            id: points[0].id,
            payloadKeys: Object.keys(points[0].payload || {}),
            vector: points[0].vector,
            denseModel: this.config.models.dense.name,
            sparseModel: this.config.models.sparse.name,
          }, null, 2));
        }

        // Upsert the batch
        const upsertResult: Record<string, unknown> = await this.client.upsert(this.config.collectionName, {
          wait: false, // Async operation for better performance
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          points: points as any, // Type assertion needed for Qdrant client compatibility
        });

        if (upsertResult.status === 'completed' || upsertResult.status === 'acknowledged') {
          processedCount += batchChunks.length;
        }

        await logBatchOperation(
          'upsert_chunks_batch',
          batchChunks.length,
          Date.now() - startTime
        );

        // Add a small delay between batches to avoid overwhelming the server
        if (i + effectiveBatchSize < chunks.length) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }

      const duration = Date.now() - startTime;
      await logSystemEvent('batch_upsert_completed', {
        totalChunks: chunks.length,
        processedCount,
        duration,
        throughput: Math.round(processedCount / (duration / 1000)),
      });
    } catch (error: unknown) {
      // Enhanced error logging for debugging
      const errorDetails: Record<string, unknown> = {
        message: error instanceof Error ? error.message : 'Unknown error',
        processedCount,
        totalChunks: chunks.length,
      };
      
      // Capture detailed API error response if available
      if (error && typeof error === 'object') {
        const errorObj = error as Record<string, unknown>;
        if ('status' in errorObj) errorDetails.status = errorObj.status;
        if ('statusText' in errorObj) errorDetails.statusText = errorObj.statusText;
        if ('data' in errorObj) errorDetails.apiResponse = errorObj.data;
      }
      
      // Log the first point structure for debugging
      if (chunks.length > 0) {
        errorDetails.samplePointStructure = {
          id: chunks[0].id,
          hasContent: !!chunks[0].content,
          contentLength: chunks[0].content?.length,
          hasDenseVector: !!chunks[0].dense_vector,
          hasSparseVector: !!chunks[0].sparse_vector,
        };
      }
      
      await logSystemEvent('batch_upsert_failed', errorDetails);
      
      // Include detailed error in exception
      let detailedError = 'Unknown error';
      if (error instanceof Error) {
        detailedError = error.message;
      } else if (error && typeof error === 'object') {
        const errorObj = error as Record<string, unknown>;
        detailedError = ((errorObj.data as Record<string, unknown>)?.status as Record<string, unknown>)?.error as string || errorObj.message as string || 'Unknown error';
      }
      throw new Error(`Failed to upsert chunks: ${detailedError}`);
    }
  }

  // Search Methods

  /**
   * Perform hybrid search using RRF fusion of dense and sparse vectors
   */
  async hybridSearch(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    if (!this.isInitialized) await this.initialize();

    const startTime = Date.now();
    const limit = Math.min(options.limit || this.config.search.defaultLimit, this.config.search.maxLimit);
    const topK = limit * 2; // Fetch more for better fusion results

    try {
      // Build filter from search options
      const filter = this.buildSearchFilter(options.filters);

      // Perform hybrid search using Qdrant Query API with RRF fusion
      const queryResponse: Record<string, unknown> = await this.client.query(this.config.collectionName, {
        query: {
          fusion: 'rrf', // Reciprocal Rank Fusion
          prefetch: [
            // Dense vector search
            {
              query: {
                text: query,
                model: this.config.models.dense.name,
              },
              using: 'dense',
              limit: topK,
              filter,
            },
            // Sparse vector search
            {
              query: {
                text: query,
                model: this.config.models.sparse.name,
              },
              using: 'sparse',
              limit: topK,
              filter,
            },
          ],
        },
        limit,
        with_payload: true,
        with_vector: false,
      });

      // Convert results to SearchResult format
      const results = this.processSearchResults((queryResponse.points as Record<string, unknown>[]) || [], options);

      const latency = Date.now() - startTime;
      await logSearchQuery(query, results.length, latency);

      return results;
    } catch (error) {
      await logSystemEvent('hybrid_search_error', {
        query: query.substring(0, 100),
        error: error instanceof Error ? error.message : 'Unknown error',
        options,
      });
      throw new Error(`Hybrid search failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Perform dense vector (semantic) search only
   */
  async denseSearch(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    if (!this.isInitialized) await this.initialize();

    const startTime = Date.now();
    const limit = Math.min(options.limit || this.config.search.defaultLimit, this.config.search.maxLimit);

    try {
      const filter = this.buildSearchFilter(options.filters);

      const searchParams: Record<string, unknown> = {
        vector: {
          name: 'dense',
          vector: {
            text: query,
            model: this.config.models.dense.name,
          },
        },
        limit,
        score_threshold: options.threshold || this.config.search.defaultThreshold,
        with_payload: true,
        with_vector: false,
        filter,
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const searchResults = await this.client.search(this.config.collectionName, searchParams as any);
      const results = this.processSearchResults(searchResults, options);

      const latency = Date.now() - startTime;
      await logSearchQuery(`[DENSE] ${query}`, results.length, latency);

      return results;
    } catch (error) {
      throw new Error(`Dense search failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Perform sparse vector (keyword) search only
   */
  async sparseSearch(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    if (!this.isInitialized) await this.initialize();

    const startTime = Date.now();
    const limit = Math.min(options.limit || this.config.search.defaultLimit, this.config.search.maxLimit);

    try {
      const filter = this.buildSearchFilter(options.filters);

      const searchParams: Record<string, unknown> = {
        vector: {
          name: 'sparse',
          vector: {
            text: query,
            model: this.config.models.sparse.name,
          },
        },
        limit,
        score_threshold: options.threshold || this.config.search.defaultThreshold,
        with_payload: true,
        with_vector: false,
        filter,
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const searchResults = await this.client.search(this.config.collectionName, searchParams as any);
      const results = this.processSearchResults(searchResults, options);

      const latency = Date.now() - startTime;
      await logSearchQuery(`[SPARSE] ${query}`, results.length, latency);

      return results;
    } catch (error) {
      throw new Error(`Sparse search failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // Utility and Health Methods

  /**
   * Perform a health check on the Qdrant service
   */
  async healthCheck(): Promise<boolean> {
    try {
      const startTime = Date.now();
      
      // Test basic connectivity
      await this.client.getCollections();
      
      const responseTime = Date.now() - startTime;
      
      // Log success with safe logging
      this.safeLogEvent('health_check_passed', {
        responseTime,
        url: this.config.url,
      });
      
      return true;
    } catch (error) {
      // Log failure with safe logging
      this.safeLogEvent('health_check_failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        url: this.config.url,
      });
      return false;
    }
  }

  /**
   * Get comprehensive health information
   */
  async getHealthInfo(): Promise<QdrantHealth> {
    const startTime = Date.now();
    
    try {
      // Test connectivity and get collections
      const collections = await this.client.getCollections();
      const responseTime = Date.now() - startTime;
      
      // Check if our collection exists
      const collectionExists = collections.collections?.some(
        col => col.name === this.config.collectionName
      ) || false;

      return {
        isAvailable: true,
        responseTimeMs: responseTime,
        collectionStatus: collectionExists ? 'exists' : 'missing',
      };
    } catch (error) {
      return {
        isAvailable: false,
        responseTimeMs: Date.now() - startTime,
        collectionStatus: 'error',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  // Private Helper Methods

  /**
   * Build search filter from SearchFilters
   */
  private buildSearchFilter(filters?: SearchFilters): Record<string, unknown> | undefined {
    if (!filters) return undefined;

    const conditions: Record<string, unknown>[] = [];

    // Document type filter
    if (filters.documentTypes && filters.documentTypes.length > 0) {
      conditions.push({
        key: 'document_metadata.documentType',
        match: { any: filters.documentTypes },
      });
    }

    // Year range filter
    if (filters.yearRange) {
      const yearConditions: Record<string, unknown>[] = [];
      if (filters.yearRange.min !== undefined) {
        yearConditions.push({
          key: 'document_metadata.year',
          range: { gte: filters.yearRange.min },
        });
      }
      if (filters.yearRange.max !== undefined) {
        yearConditions.push({
          key: 'document_metadata.year',
          range: { lte: filters.yearRange.max },
        });
      }
      conditions.push(...yearConditions);
    }

    // Material types filter (must contain all specified types)
    if (filters.materialTypes && filters.materialTypes.length > 0) {
      for (const materialType of filters.materialTypes) {
        conditions.push({
          key: 'document_metadata.materialTypes',
          match: { value: materialType },
        });
      }
    }

    // Topics filter
    if (filters.topics && filters.topics.length > 0) {
      for (const topic of filters.topics) {
        conditions.push({
          key: 'document_metadata.topics',
          match: { value: topic },
        });
      }
    }

    // Relevant segments filter
    if (filters.relevantSegments && filters.relevantSegments.length > 0) {
      conditions.push({
        key: 'document_metadata.relevantSegments',
        match: { any: filters.relevantSegments },
      });
    }

    // Core reference filter
    if (filters.isCoreReference !== undefined) {
      conditions.push({
        key: 'document_metadata.isCoreReference',
        match: { value: filters.isCoreReference },
      });
    }

    // Document IDs filter
    if (filters.documentIds && filters.documentIds.length > 0) {
      conditions.push({
        key: 'document_metadata.id',
        match: { any: filters.documentIds },
      });
    }

    // Filenames filter
    if (filters.filenames && filters.filenames.length > 0) {
      conditions.push({
        key: 'document_metadata.filename',
        match: { any: filters.filenames },
      });
    }

    // Chunk size range filter
    if (filters.chunkSizeRange) {
      if (filters.chunkSizeRange.minTokens !== undefined) {
        conditions.push({
          key: 'chunk_metadata.token_count',
          range: { gte: filters.chunkSizeRange.minTokens },
        });
      }
      if (filters.chunkSizeRange.maxTokens !== undefined) {
        conditions.push({
          key: 'chunk_metadata.token_count',
          range: { lte: filters.chunkSizeRange.maxTokens },
        });
      }
    }

    // Ingestion date range filter
    if (filters.ingestionDateRange) {
      if (filters.ingestionDateRange.from) {
        conditions.push({
          key: 'chunk_metadata.ingestion_timestamp',
          range: { gte: filters.ingestionDateRange.from },
        });
      }
      if (filters.ingestionDateRange.to) {
        conditions.push({
          key: 'chunk_metadata.ingestion_timestamp',
          range: { lte: filters.ingestionDateRange.to },
        });
      }
    }

    return conditions.length > 0 ? { must: conditions } : undefined;
  }

  /**
   * Process raw search results into SearchResult format
   */
  private processSearchResults(points: Record<string, unknown>[], options: SearchOptions): SearchResult[] {
    return points.map(point => {
      const payload = point.payload as Record<string, unknown> | undefined;
      const result: SearchResult = {
        id: String(point.id),
        score: Number(point.score) || 0,
        content: String(payload?.content || ''),
        document_metadata: (payload?.document_metadata as DocumentMetadata) || {} as DocumentMetadata,
        chunk_metadata: (payload?.chunk_metadata as ChunkMetadata) || {} as ChunkMetadata,
      };

      // Add individual vector scores if requested and available
      if (options.includeVectorScores && point.vector_scores) {
        const vectorScores = point.vector_scores as Record<string, unknown>;
        result.dense_score = Number(vectorScores.dense) || 0;
        result.sparse_score = Number(vectorScores.sparse) || 0;
      }

      // Add highlights if requested and available
      if (options.includeHighlights && point.highlights) {
        result.highlights = point.highlights as string[];
      }

      return result;
    });
  }
}

/**
 * Singleton instance of QdrantManager
 */
let managerInstance: QdrantManager | null = null;

/**
 * Get the singleton QdrantManager instance
 */
export function getQdrantManager(): QdrantManager {
  if (!managerInstance) {
    managerInstance = new QdrantManager();
  }
  return managerInstance;
}

/**
 * Reset the manager instance (useful for testing)
 */
export function resetQdrantManager(): void {
  managerInstance = null;
}

// Export convenience functions for easier usage
export const qdrantManager = getQdrantManager();

// Convenience functions
export const initializeQdrant = () => qdrantManager.initialize();
export const createQdrantCollection = (recreate?: boolean) => qdrantManager.createCollection(recreate);
export const qdrantHealthCheck = () => qdrantManager.healthCheck();
export const upsertDocumentChunks = (chunks: QdrantChunk[], batchSize?: number) => 
  qdrantManager.upsertChunks(chunks, batchSize);
export const deleteDocumentChunks = (documentId: string) => 
  qdrantManager.deleteDocumentChunks(documentId);
export const countDocumentChunks = (documentId: string) => 
  qdrantManager.countDocumentChunks(documentId);
export const hybridSearch = (query: string, options?: SearchOptions) => 
  qdrantManager.hybridSearch(query, options);
export const denseSearch = (query: string, options?: SearchOptions) => 
  qdrantManager.denseSearch(query, options);
export const sparseSearch = (query: string, options?: SearchOptions) => 
  qdrantManager.sparseSearch(query, options);

export default QdrantManager;