/**
 * Qdrant Configuration Management
 * 
 * This module provides comprehensive configuration management for the Qdrant hybrid search system.
 * It handles environment variable loading, validation, and provides a configured instance
 * for use throughout the application.
 */

import { z } from 'zod';

/**
 * Configuration schema for Qdrant connection and behavior
 */
const QdrantConfigSchema = z.object({
  /** Qdrant server URL */
  url: z.string().url('Invalid Qdrant URL'),
  
  /** API key for Qdrant authentication */
  apiKey: z.string().min(1, 'Qdrant API key is required').optional(),
  
  /** Collection name for storing document chunks */
  collectionName: z.string().min(1, 'Collection name is required'),
  
  /** Model configurations */
  models: z.object({
    /** Dense embedding model configuration */
    dense: z.object({
      /** Model name for dense embeddings */
      name: z.string().min(1, 'Dense model name is required'),
      /** Vector dimensions for dense embeddings */
      dimensions: z.number().int().positive('Dense dimensions must be positive'),
      /** API endpoint for dense embeddings */
      endpoint: z.string().url('Invalid dense model endpoint').optional(),
    }),
    
    /** Sparse embedding model configuration (BM25, SPLADE, etc.) */
    sparse: z.object({
      /** Model name for sparse embeddings */
      name: z.string().min(1, 'Sparse model name is required'),
      /** API endpoint for sparse embeddings */
      endpoint: z.string().url('Invalid sparse model endpoint').optional(),
    }),
  }),
  
  /** Text chunking configuration */
  chunking: z.object({
    /** Size of each text chunk in tokens */
    chunkSize: z.number().int().positive('Chunk size must be positive'),
    /** Overlap between consecutive chunks in tokens */
    overlapSize: z.number().int().min(0, 'Overlap size must be non-negative'),
    /** Minimum chunk size in tokens */
    minChunkSize: z.number().int().positive('Min chunk size must be positive'),
    /** Maximum chunk size in tokens */
    maxChunkSize: z.number().int().positive('Max chunk size must be positive'),
  }),
  
  /** Batch processing configuration */
  batch: z.object({
    /** Size of batches for bulk operations */
    size: z.number().int().positive('Batch size must be positive'),
    /** Timeout for batch operations in milliseconds */
    timeoutMs: z.number().int().positive('Batch timeout must be positive'),
  }),
  
  /** Search configuration */
  search: z.object({
    /** Default limit for search results */
    defaultLimit: z.number().int().positive('Default limit must be positive'),
    /** Maximum limit for search results */
    maxLimit: z.number().int().positive('Max limit must be positive'),
    /** Default similarity threshold */
    defaultThreshold: z.number().min(0).max(1, 'Threshold must be between 0 and 1'),
  }),
});

/**
 * Inferred TypeScript type for Qdrant configuration
 */
export type QdrantConfig = z.infer<typeof QdrantConfigSchema>;

/**
 * Environment variable configuration with defaults
 */
const DEFAULT_CONFIG: Partial<QdrantConfig> = {
  collectionName: 'document_chunks',
  models: {
    dense: {
      name: 'mixedbread-ai/mxbai-embed-large-v1',
      dimensions: 1024,
    },
    sparse: {
      name: 'qdrant/bm25',
    },
  },
  chunking: {
    chunkSize: 400,      // 400 tokens per chunk
    overlapSize: 80,     // 80 token overlap (20%)
    minChunkSize: 100,   // Minimum chunk size
    maxChunkSize: 480,   // Max with overlap (400 + 80)
  },
  batch: {
    size: 100,
    timeoutMs: 60000, // 60 seconds
  },
  search: {
    defaultLimit: 20,
    maxLimit: 100,
    defaultThreshold: 0.7,
  },
};

/**
 * Load configuration from environment variables with validation
 * 
 * @returns Validated Qdrant configuration
 * @throws Error if configuration is invalid or required variables are missing
 */
export function loadQdrantConfig(): QdrantConfig {
  const rawConfig = {
    url: process.env.QDRANT_URL || 'http://localhost:6333',
    apiKey: process.env.QDRANT_API_KEY,
    collectionName: process.env.QDRANT_COLLECTION_NAME || DEFAULT_CONFIG.collectionName,
    models: {
      dense: {
        name: process.env.QDRANT_DENSE_MODEL || DEFAULT_CONFIG.models!.dense.name,
        dimensions: parseInt(process.env.QDRANT_DENSE_DIMENSIONS || String(DEFAULT_CONFIG.models!.dense.dimensions)),
        endpoint: process.env.QDRANT_DENSE_ENDPOINT,
      },
      sparse: {
        name: process.env.QDRANT_SPARSE_MODEL || DEFAULT_CONFIG.models!.sparse.name,
        endpoint: process.env.QDRANT_SPARSE_ENDPOINT,
      },
    },
    chunking: {
      chunkSize: parseInt(process.env.QDRANT_CHUNK_SIZE || String(DEFAULT_CONFIG.chunking!.chunkSize)),
      overlapSize: parseInt(process.env.QDRANT_OVERLAP_SIZE || String(DEFAULT_CONFIG.chunking!.overlapSize)),
      minChunkSize: parseInt(process.env.QDRANT_MIN_CHUNK_SIZE || String(DEFAULT_CONFIG.chunking!.minChunkSize)),
      maxChunkSize: parseInt(process.env.QDRANT_MAX_CHUNK_SIZE || String(DEFAULT_CONFIG.chunking!.maxChunkSize)),
    },
    batch: {
      size: parseInt(process.env.QDRANT_BATCH_SIZE || String(DEFAULT_CONFIG.batch!.size)),
      timeoutMs: parseInt(process.env.QDRANT_BATCH_TIMEOUT_MS || String(DEFAULT_CONFIG.batch!.timeoutMs)),
    },
    search: {
      defaultLimit: parseInt(process.env.QDRANT_DEFAULT_LIMIT || String(DEFAULT_CONFIG.search!.defaultLimit)),
      maxLimit: parseInt(process.env.QDRANT_MAX_LIMIT || String(DEFAULT_CONFIG.search!.maxLimit)),
      defaultThreshold: parseFloat(process.env.QDRANT_DEFAULT_THRESHOLD || String(DEFAULT_CONFIG.search!.defaultThreshold)),
    },
  };

  try {
    return QdrantConfigSchema.parse(rawConfig);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errorMessages = error.errors.map(err => `${err.path.join('.')}: ${err.message}`);
      throw new Error(`Qdrant configuration validation failed:\n${errorMessages.join('\n')}`);
    }
    throw error;
  }
}

/**
 * Validate a configuration object
 * 
 * @param config - Configuration object to validate
 * @returns Validated configuration
 * @throws Error if configuration is invalid
 */
export function validateQdrantConfig(config: unknown): QdrantConfig {
  try {
    return QdrantConfigSchema.parse(config);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errorMessages = error.errors.map(err => `${err.path.join('.')}: ${err.message}`);
      throw new Error(`Qdrant configuration validation failed:\n${errorMessages.join('\n')}`);
    }
    throw error;
  }
}

/**
 * Check if Qdrant is configured (has required environment variables)
 * 
 * @returns True if Qdrant appears to be configured
 */
export function isQdrantConfigured(): boolean {
  return !!(process.env.QDRANT_URL || process.env.NODE_ENV === 'development');
}

/**
 * Singleton instance of the configuration
 * Lazy-loaded to ensure environment variables are available
 */
let configInstance: QdrantConfig | null = null;

/**
 * Get the current Qdrant configuration instance
 * 
 * @returns Validated Qdrant configuration
 * @throws Error if configuration is invalid or required variables are missing
 */
export function getQdrantConfig(): QdrantConfig {
  if (!configInstance) {
    configInstance = loadQdrantConfig();
  }
  return configInstance;
}

/**
 * Reset the configuration instance (useful for testing)
 */
export function resetQdrantConfig(): void {
  configInstance = null;
}

/**
 * Get configuration summary for logging/debugging
 * 
 * @returns Safe configuration summary (without sensitive data)
 */
export function getConfigSummary(): Record<string, unknown> {
  try {
    const config = getQdrantConfig();
    return {
      url: config.url,
      hasApiKey: !!config.apiKey,
      collectionName: config.collectionName,
      denseModel: config.models.dense.name,
      denseDimensions: config.models.dense.dimensions,
      sparseModel: config.models.sparse.name,
      chunkSize: config.chunking.chunkSize,
      overlapSize: config.chunking.overlapSize,
      batchSize: config.batch.size,
      defaultLimit: config.search.defaultLimit,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Unknown configuration error',
    };
  }
}