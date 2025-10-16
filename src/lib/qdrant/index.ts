/**
 * Qdrant Hybrid Search System
 * 
 * This module provides a comprehensive hybrid search system using Qdrant vector database.
 * It combines dense (semantic) and sparse (lexical) embeddings for optimal search results.
 */

// Configuration management
export {
  type QdrantConfig,
  loadQdrantConfig,
  validateQdrantConfig,
  isQdrantConfigured,
  getQdrantConfig,
  resetQdrantConfig,
  getConfigSummary,
} from './config';

// Type definitions
export type {
  DocumentMetadata,
  ChunkMetadata,
  QdrantChunk,
  SearchFilters,
  SearchResult,
  SearchOptions,
  IngestionMetrics,
  IngestionError,
  BatchOperation,
  BatchOperationResult,
  CollectionStats,
  QdrantHealth,
  EmbeddingConfig,
} from './types';

// Semantic chunking functionality
export {
  chunkByHeaders,
  countTokens,
  generateChunkHash,
  extractSectionTitle,
  preserveCodeBlocks,
  splitSection,
  analyzeChunks,
  validateChunks,
} from './chunker';

// Qdrant management
export {
  QdrantManager,
  getQdrantManager,
  resetQdrantManager,
  qdrantManager,
  initializeQdrant,
  createQdrantCollection,
  qdrantHealthCheck,
  upsertDocumentChunks,
  deleteDocumentChunks,
  countDocumentChunks,
  hybridSearch,
  denseSearch,
  sparseSearch,
} from './manager';

// Logging functionality
export {
  type LogEntry,
  type Metrics,
  type LoggerConfig,
  QdrantLogger,
  logger,
  logDocumentStart,
  logDocumentCompleted,
  logDocumentError,
  logSearchQuery,
  logSystemEvent,
  logBatchOperation,
  updateMetrics,
  getMetrics,
  saveMetrics,
  createLogDirectory,
} from './logger';

// Main ingestion pipeline
export {
  type ProcessingResult,
  type BatchProcessingResult,
  type PipelineStats,
  type PipelineOptions,
  IngestionPipeline,
  createIngestionPipeline,
  pipeline,
  initializePipeline,
  processDocument,
  processDocuments,
  searchDocuments,
  deleteDocument,
  getPipelineStats,
  finalizePipeline,
} from './pipeline';