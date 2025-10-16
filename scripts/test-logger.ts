import { 
  QdrantLogger,
  logDocumentStart,
  logDocumentCompleted,
  logDocumentError,
  logSearchQuery,
  logSystemEvent,
  logBatchOperation,
  getMetrics,
  saveMetrics,
  createLogDirectory
} from '../src/lib/qdrant/logger';

async function testLoggingSystem() {
  console.log('🧪 Testing Qdrant Logging System\n');

  try {
    // Initialize the logger
    console.log('1. Initializing logger...');
    await createLogDirectory();
    
    // Test system events
    console.log('2. Testing system events...');
    await logSystemEvent('test_started', { testSuite: 'logger_test', version: '1.0.0' });
    
    // Test document processing logs
    console.log('3. Testing document processing logs...');
    const documentId = 'doc_test_123';
    const filename = 'test-document.pdf';
    
    await logDocumentStart(documentId, filename);
    
    // Simulate processing time
    await new Promise(resolve => setTimeout(resolve, 100));
    
    await logDocumentCompleted(documentId, 25, 150);
    
    // Test error logging
    console.log('4. Testing error logging...');
    const testError = new Error('Test error for logging system');
    await logDocumentError('doc_error_456', testError, { 
      step: 'chunking',
      chunkIndex: 5,
      originalSize: 1024 
    });
    
    // Test search query logging
    console.log('5. Testing search query logging...');
    await logSearchQuery('test query for similarity search', 10, 45);
    await logSearchQuery('another test query with longer text that should be truncated if too long', 5, 32);
    
    // Test batch operations
    console.log('6. Testing batch operation logging...');
    await logBatchOperation('index_chunks', 100, 2500);
    await logBatchOperation('delete_collection', 1, 150);
    
    // Test multiple documents to verify metrics
    console.log('7. Testing multiple documents for metrics...');
    for (let i = 0; i < 5; i++) {
      const docId = `batch_doc_${i}`;
      await logDocumentStart(docId, `batch-file-${i}.md`);
      
      // Simulate variable processing times and chunk counts
      const chunks = Math.floor(Math.random() * 20) + 5;
      const processingTime = Math.floor(Math.random() * 500) + 100;
      
      await logDocumentCompleted(docId, chunks, processingTime);
    }
    
    // Get and display metrics
    console.log('8. Displaying current metrics...');
    const metrics = getMetrics();
    console.log('Current Metrics:');
    console.log(JSON.stringify(metrics, null, 2));
    
    // Save metrics to file
    console.log('9. Saving metrics to file...');
    const metricsPath = await saveMetrics();
    console.log(`Metrics saved to: ${metricsPath}`);
    
    // Test final system event
    await logSystemEvent('test_completed', { 
      totalDocuments: metrics.documents_processed,
      totalErrors: metrics.errors,
      duration: Date.now() - new Date(metrics.start_time).getTime()
    });
    
    console.log('\n✅ All logging tests completed successfully!');
    console.log(`📊 Processed ${metrics.documents_processed} documents with ${metrics.chunks_created} chunks`);
    console.log(`⚡ Average processing time: ${metrics.avg_processing_time_per_doc.toFixed(2)}ms per document`);
    console.log(`🔍 Executed ${metrics.search_queries} search queries`);
    console.log(`❌ Encountered ${metrics.errors} errors`);
    
    // Test logger shutdown
    const logger = QdrantLogger.getInstance();
    await logger.shutdown();
    console.log('🔄 Logger shutdown completed');
    
  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  }
}

// Run the test
if (require.main === module) {
  testLoggingSystem()
    .then(() => {
      console.log('\n🎉 Logging system test suite completed!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('💥 Test suite failed:', error);
      process.exit(1);
    });
}