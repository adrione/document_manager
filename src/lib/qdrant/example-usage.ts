/**
 * Example Usage of the Qdrant Ingestion Pipeline
 * 
 * This file demonstrates how to use the main ingestion pipeline for various scenarios:
 * - Single document processing
 * - Batch document processing
 * - Searching documents
 * - Pipeline management
 */

import {
  IngestionPipeline,
  createIngestionPipeline,
  pipeline,
  DocumentMetadata,
  SearchOptions,
  PipelineOptions,
  ProcessingResult,
  BatchProcessingResult,
} from './pipeline';

// Example document metadata
const sampleMetadata: DocumentMetadata = {
  id: 'doc_001',
  title: 'Introduction to Creatine Supplementation',
  filename: 'creatine_intro.md',
  documentType: 'study',
  year: 2023,
  materialTypes: ['Creatine', 'Supplementation'],
  topics: ['Exercise Performance', 'Muscle Growth', 'Safety'],
  relevantSegments: ['Methods', 'Results', 'Discussion'],
  isCoreReference: true,
};

const sampleMarkdown = `
# Introduction to Creatine Supplementation

Creatine is one of the most researched supplements in sports nutrition.

## What is Creatine?

Creatine is a naturally occurring compound found in muscle cells.

### Chemical Structure

The chemical formula for creatine is C₄H₉N₃O₂.

## Benefits of Creatine

Research shows several key benefits:

### Performance Enhancement

- Increased power output
- Improved sprint performance
- Enhanced muscle strength

### Muscle Growth

Studies indicate creatine may support:
- Increased muscle mass
- Better training volume
- Faster recovery

## Usage Guidelines

### Dosing Protocol

The standard protocol involves:

1. **Loading Phase**: 20g daily for 5-7 days
2. **Maintenance Phase**: 3-5g daily thereafter

### Timing

- Can be taken at any time of day
- May be more effective post-workout
- Consider combining with carbohydrates

## Safety Considerations

Creatine is generally well-tolerated but consider:

- Adequate hydration is important
- Some individuals may experience digestive issues
- Consult healthcare provider if you have kidney concerns

## Conclusion

Creatine supplementation is a safe and effective way to enhance athletic performance and support muscle growth when used appropriately.
`;

/**
 * Example 1: Single Document Processing
 */
async function processSingleDocument() {
  console.log('=== Single Document Processing Example ===');
  
  try {
    // Initialize pipeline with custom options
    const customPipeline = createIngestionPipeline({
      maxConcurrency: 1,
      validateChunks: true,
      recreateCollection: false,
    });

    // Initialize the pipeline
    await customPipeline.initialize();

    // Process a single document
    const result = await customPipeline.processDocument(
      sampleMarkdown,
      sampleMetadata,
      true // updateMode: replace existing document
    );

    console.log('Processing result:', {
      success: result.success,
      documentId: result.documentId,
      chunksCreated: result.chunksCreated,
      processingTime: `${result.processingTime}ms`,
      error: result.error,
    });

    // Get pipeline statistics
    const stats = await customPipeline.getStats();
    console.log('Pipeline stats:', {
      isInitialized: stats.isInitialized,
      qdrantHealthy: stats.qdrantHealth.isAvailable,
      totalVectors: stats.collectionStats?.totalVectors || 0,
      documentsProcessed: stats.metrics.documents_processed,
      chunksCreated: stats.metrics.chunks_created,
    });

  } catch (error) {
    console.error('Single document processing failed:', error);
  }
}

/**
 * Example 2: Batch Document Processing
 */
async function processBatchDocuments() {
  console.log('\n=== Batch Document Processing Example ===');
  
  try {
    // Create multiple sample documents
    const documents = [
      {
        text: sampleMarkdown,
        metadata: { ...sampleMetadata, id: 'doc_001', filename: 'creatine_intro.md' },
      },
      {
        text: sampleMarkdown.replace('Creatine', 'Protein'),
        metadata: {
          ...sampleMetadata,
          id: 'doc_002',
          title: 'Protein Supplementation Guide',
          filename: 'protein_guide.md',
          materialTypes: ['Protein', 'Supplementation'],
        },
      },
      {
        text: sampleMarkdown.replace('Creatine', 'Beta-Alanine'),
        metadata: {
          ...sampleMetadata,
          id: 'doc_003',
          title: 'Beta-Alanine Research Overview',
          filename: 'beta_alanine.md',
          materialTypes: ['Beta-Alanine', 'Performance'],
        },
      },
    ];

    // Process documents in batch with concurrent processing
    const batchResult = await pipeline.processDocuments(
      documents,
      true, // updateMode
      { maxConcurrency: 2, validateChunks: true }
    );

    console.log('Batch processing result:', {
      totalDocuments: batchResult.totalDocuments,
      successful: batchResult.successfulDocuments,
      failed: batchResult.failedDocuments,
      totalChunks: batchResult.totalChunks,
      processingTime: `${batchResult.processingTime}ms`,
      errors: batchResult.errors,
    });

  } catch (error) {
    console.error('Batch processing failed:', error);
  }
}

/**
 * Example 3: Document Search
 */
async function searchDocuments() {
  console.log('\n=== Document Search Example ===');
  
  try {
    // Ensure pipeline is initialized
    await pipeline.initialize();

    // Basic search
    const basicResults = await pipeline.searchDocuments('creatine benefits performance');
    console.log('Basic search results:', basicResults.length);

    // Advanced search with filters
    const searchOptions: SearchOptions = {
      limit: 10,
      threshold: 0.7,
      filters: {
        documentTypes: ['study'],
        materialTypes: ['Creatine'],
        isCoreReference: true,
        yearRange: { min: 2020, max: 2024 },
      },
      includeHighlights: true,
      includeVectorScores: true,
    };

    const filteredResults = await pipeline.searchDocuments(
      'muscle growth and strength gains',
      searchOptions
    );

    console.log('Filtered search results:');
    filteredResults.forEach((result, index) => {
      console.log(`${index + 1}. ${result.document_metadata.title}`);
      console.log(`   Score: ${result.score.toFixed(3)}`);
      console.log(`   Source: ${result.chunk_metadata.source_file}`);
      console.log(`   Section: ${result.chunk_metadata.section_title || 'N/A'}`);
      console.log(`   Content: ${result.content.substring(0, 100)}...`);
      if (result.dense_score && result.sparse_score) {
        console.log(`   Dense: ${result.dense_score.toFixed(3)}, Sparse: ${result.sparse_score.toFixed(3)}`);
      }
      console.log('---');
    });

    // Search by specific topics
    const topicResults = await pipeline.searchDocuments('safety considerations dosing', {
      limit: 5,
      filters: {
        topics: ['Safety'],
      },
    });

    console.log(`Topic-filtered results: ${topicResults.length}`);

  } catch (error) {
    console.error('Search failed:', error);
  }
}

/**
 * Example 4: Document Management
 */
async function manageDocuments() {
  console.log('\n=== Document Management Example ===');
  
  try {
    // Count chunks for a specific document
    const chunkCount = await pipeline.getManager().countDocumentChunks('doc_001');
    console.log(`Document doc_001 has ${chunkCount} chunks`);

    // Delete a specific document
    const deletedChunks = await pipeline.deleteDocument('doc_002');
    console.log(`Deleted ${deletedChunks} chunks from doc_002`);

    // Get comprehensive pipeline statistics
    const stats = await pipeline.getStats();
    console.log('Current pipeline statistics:', {
      initialized: stats.isInitialized,
      qdrantHealth: stats.qdrantHealth.isAvailable,
      collectionExists: stats.qdrantHealth.collectionStatus === 'exists',
      totalVectors: stats.collectionStats?.totalVectors || 0,
      metrics: {
        documentsProcessed: stats.metrics.documents_processed,
        chunksCreated: stats.metrics.chunks_created,
        searchQueries: stats.metrics.search_queries,
        errors: stats.metrics.errors,
        avgChunkSize: Math.round(stats.metrics.avg_chunk_size || 0),
        avgProcessingTime: Math.round(stats.metrics.avg_processing_time_per_doc || 0),
      },
    });

  } catch (error) {
    console.error('Document management failed:', error);
  }
}

/**
 * Example 5: Pipeline Lifecycle Management
 */
async function pipelineLifecycle() {
  console.log('\n=== Pipeline Lifecycle Example ===');
  
  try {
    // Create a new pipeline with specific configuration
    const testPipeline = createIngestionPipeline({
      maxConcurrency: 1,
      chunkBatchSize: 50,
      validateChunks: true,
      recreateCollection: false,
    });

    // Initialize with collection recreation
    console.log('Initializing pipeline...');
    await testPipeline.initialize(false);

    // Check if pipeline is ready
    console.log('Pipeline ready:', testPipeline.isReady());

    // Reset metrics for a new ingestion session
    await testPipeline.resetMetrics();
    console.log('Metrics reset');

    // Process some test data
    const quickTest = await testPipeline.processDocument(
      '# Quick Test\nThis is a test document.',
      {
        ...sampleMetadata,
        id: 'test_doc',
        title: 'Quick Test',
        filename: 'test.md',
      }
    );

    console.log('Quick test result:', quickTest.success);

    // Finalize pipeline (saves metrics and shuts down)
    await testPipeline.finalize();
    console.log('Pipeline finalized');

  } catch (error) {
    console.error('Pipeline lifecycle failed:', error);
  }
}

/**
 * Run all examples
 */
async function runAllExamples() {
  console.log('🚀 Qdrant Ingestion Pipeline Examples\n');
  
  try {
    await processSingleDocument();
    await processBatchDocuments();
    await searchDocuments();
    await manageDocuments();
    await pipelineLifecycle();
    
    console.log('\n✅ All examples completed successfully!');
  } catch (error) {
    console.error('❌ Examples failed:', error);
  } finally {
    // Always finalize the default pipeline
    try {
      await pipeline.finalize();
    } catch (error) {
      console.error('Failed to finalize pipeline:', error);
    }
  }
}

// Export functions for individual use
export {
  processSingleDocument,
  processBatchDocuments,
  searchDocuments,
  manageDocuments,
  pipelineLifecycle,
  runAllExamples,
};

// Auto-run if this file is executed directly
if (require.main === module) {
  runAllExamples()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('Examples failed:', error);
      process.exit(1);
    });
}