/**
 * Qdrant Hybrid Search Type Definitions
 * 
 * This module contains comprehensive type definitions for the Qdrant hybrid search system,
 * including document metadata, chunk structures, search filters, and ingestion metrics.
 */

/**
 * Main document metadata interface based on the application's document schema.
 * This represents the structured metadata extracted from documents.
 */
export interface DocumentMetadata {
  /** Unique document identifier */
  id: string;
  
  /** Document title */
  title: string;
  
  /** Original filename of the document */
  filename: string;
  
  /** Type of document (study, overview, guideline, news, other) */
  documentType: 'study' | 'overview' | 'guideline' | 'news' | 'other';
  
  /** Publication year (nullable for documents without clear publication dates) */
  year: number | null;
  
  /** 
   * Material types associated with the document
   * Examples: ["Creatine", "Resistance Training", "Supplementation"]
   */
  materialTypes: string[];
  
  /** 
   * Topics covered in the document
   * Examples: ["Exercise Performance", "Muscle Growth", "Safety"]
   */
  topics: string[];
  
  /** 
   * Relevant segments or sections identified in the document
   * Examples: ["Methods", "Results", "Discussion"]
   */
  relevantSegments: string[];
  
  /** Whether this document is marked as a core reference */
  isCoreReference: boolean;
}

/**
 * Auto-generated metadata for document chunks.
 * This metadata is automatically created during the chunking process.
 */
export interface ChunkMetadata {
  /** Source file identifier that this chunk belongs to */
  source_file: string;
  
  /** Title of the section this chunk belongs to (if available) */
  section_title?: string;
  
  /** Index of this chunk within the document (0-based) */
  chunk_index: number;
  
  /** Total number of chunks in the source document */
  total_chunks: number;
  
  /** Character count in this chunk */
  char_count: number;
  
  /** Token count in this chunk */
  token_count: number;
  
  /** Hash of the chunk content for deduplication */
  chunk_hash: string;
  
  /** Timestamp when this chunk was ingested */
  ingestion_timestamp: string;
}

/**
 * Complete Qdrant chunk interface combining document metadata and chunk metadata.
 * This represents a single searchable unit in the Qdrant collection.
 */
export interface QdrantChunk {
  /** Unique chunk identifier (usually source_id + chunk_index) */
  id: string;
  
  /** Actual text content of the chunk */
  content: string;
  
  /** Dense embedding vector for semantic similarity search */
  dense_vector: number[];
  
  /** 
   * Sparse embedding vector for keyword/lexical search
   * Represented as a map of token IDs to weights
   */
  sparse_vector: Record<string, number>;
  
  /** Document-level metadata */
  document_metadata: DocumentMetadata;
  
  /** Chunk-level metadata */
  chunk_metadata: ChunkMetadata;
}

/**
 * Search filters for querying the Qdrant collection.
 * Supports filtering by various document and chunk attributes.
 */
export interface SearchFilters {
  /** Filter by document types */
  documentTypes?: ('study' | 'overview' | 'guideline' | 'news' | 'other')[];
  
  /** Filter by publication year range */
  yearRange?: {
    min?: number;
    max?: number;
  };
  
  /** Filter by material types (must contain all specified types) */
  materialTypes?: string[];
  
  /** Filter by topics (must contain all specified topics) */
  topics?: string[];
  
  /** Filter by relevant segments */
  relevantSegments?: string[];
  
  /** Filter by core reference status */
  isCoreReference?: boolean;
  
  /** Filter by specific document IDs */
  documentIds?: string[];
  
  /** Filter by specific filenames */
  filenames?: string[];
  
  /** Filter by chunk size range */
  chunkSizeRange?: {
    minTokens?: number;
    maxTokens?: number;
  };
  
  /** Filter by ingestion date range */
  ingestionDateRange?: {
    from?: string; // ISO date string
    to?: string;   // ISO date string
  };
}

/**
 * Search result from Qdrant queries.
 * Contains the matched chunk with similarity scores and metadata.
 */
export interface SearchResult {
  /** Unique chunk identifier */
  id: string;
  
  /** Overall similarity score (combined dense + sparse) */
  score: number;
  
  /** Dense vector similarity score */
  dense_score?: number;
  
  /** Sparse vector similarity score */
  sparse_score?: number;
  
  /** Matched chunk content */
  content: string;
  
  /** Document-level metadata for the matched chunk */
  document_metadata: DocumentMetadata;
  
  /** Chunk-level metadata */
  chunk_metadata: ChunkMetadata;
  
  /** Highlighted snippets (if text highlighting is enabled) */
  highlights?: string[];
}

/**
 * Search options for customizing search behavior.
 */
export interface SearchOptions {
  /** Maximum number of results to return */
  limit?: number;
  
  /** Minimum similarity score threshold */
  threshold?: number;
  
  /** Filters to apply to the search */
  filters?: SearchFilters;
  
  /** Weight for dense vector search (0-1, default 0.7) */
  denseWeight?: number;
  
  /** Weight for sparse vector search (0-1, default 0.3) */
  sparseWeight?: number;
  
  /** Whether to return highlighted text snippets */
  includeHighlights?: boolean;
  
  /** Whether to include individual vector scores */
  includeVectorScores?: boolean;
}

/**
 * Metrics collected during document ingestion process.
 */
export interface IngestionMetrics {
  /** Total number of documents processed */
  documentsProcessed: number;
  
  /** Total number of chunks created */
  chunksCreated: number;
  
  /** Total number of tokens processed */
  tokensProcessed: number;
  
  /** Total character count processed */
  charactersProcessed: number;
  
  /** Number of successful ingestions */
  successfulIngestions: number;
  
  /** Number of failed ingestions */
  failedIngestions: number;
  
  /** Start time of ingestion batch */
  startTime: string;
  
  /** End time of ingestion batch */
  endTime?: string;
  
  /** Duration in milliseconds */
  durationMs?: number;
  
  /** Average tokens per chunk */
  avgTokensPerChunk?: number;
  
  /** Average characters per chunk */
  avgCharsPerChunk?: number;
  
  /** Errors encountered during ingestion */
  errors?: IngestionError[];
}

/**
 * Error information for failed ingestions.
 */
export interface IngestionError {
  /** Document ID that failed */
  documentId: string;
  
  /** Error message */
  message: string;
  
  /** Error type/category */
  type: 'chunking' | 'embedding' | 'indexing' | 'validation' | 'unknown';
  
  /** Timestamp when error occurred */
  timestamp: string;
  
  /** Stack trace (in development) */
  stackTrace?: string;
}

/**
 * Batch operation request for bulk operations.
 */
export interface BatchOperation {
  /** Type of operation */
  operation: 'upsert' | 'delete' | 'update';
  
  /** Chunks to process (for upsert/update operations) */
  chunks?: QdrantChunk[];
  
  /** IDs to delete (for delete operations) */
  ids?: string[];
  
  /** Batch identifier for tracking */
  batchId?: string;
}

/**
 * Result of a batch operation.
 */
export interface BatchOperationResult {
  /** Batch identifier */
  batchId?: string;
  
  /** Operation type that was performed */
  operation: 'upsert' | 'delete' | 'update';
  
  /** Number of items successfully processed */
  successful: number;
  
  /** Number of items that failed */
  failed: number;
  
  /** Total items in the batch */
  total: number;
  
  /** Errors that occurred during processing */
  errors?: IngestionError[];
  
  /** Duration of the batch operation in milliseconds */
  durationMs: number;
}

/**
 * Collection status and statistics.
 */
export interface CollectionStats {
  /** Collection name */
  name: string;
  
  /** Total number of vectors/chunks in the collection */
  totalVectors: number;
  
  /** Total storage size in bytes */
  storageSize: number;
  
  /** Index status */
  indexStatus: 'ready' | 'building' | 'error';
  
  /** Collection configuration */
  config: {
    vectorSize: number;
    distance: string;
    hasPayload: boolean;
  };
  
  /** Last modification timestamp */
  lastModified: string;
}

/**
 * Health check result for Qdrant service.
 */
export interface QdrantHealth {
  /** Whether Qdrant is available */
  isAvailable: boolean;
  
  /** Response time in milliseconds */
  responseTimeMs?: number;
  
  /** Qdrant version */
  version?: string;
  
  /** Collection status */
  collectionStatus?: 'exists' | 'missing' | 'error';
  
  /** Error message if health check failed */
  error?: string;
}

/**
 * Configuration for creating embeddings.
 */
export interface EmbeddingConfig {
  /** Model to use for dense embeddings */
  denseModel: string;
  
  /** Model to use for sparse embeddings */
  sparseModel: string;
  
  /** API endpoint for embedding service */
  endpoint?: string;
  
  /** API key for embedding service */
  apiKey?: string;
  
  /** Batch size for embedding generation */
  batchSize: number;
  
  /** Timeout for embedding requests */
  timeoutMs: number;
}