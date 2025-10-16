#!/usr/bin/env tsx

/**
 * Test script to call the Qdrant Sync API endpoint directly
 * 
 * This script makes an HTTP request to test the actual endpoint
 */

async function testQdrantSyncEndpoint() {
  console.log('🧪 Testing Qdrant Sync API Endpoint (HTTP Request)');
  console.log('==================================================\n');

  try {
    const response = await fetch('http://localhost:3001/api/qdrant/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      }
    });

    console.log(`📤 Request sent to: http://localhost:3001/api/qdrant/sync`);
    console.log(`📥 Response status: ${response.status} ${response.statusText}`);
    
    const data = await response.json();
    
    console.log('\n📊 Response data:');
    console.log('==================');
    console.log(JSON.stringify(data, null, 2));

    if (response.status === 401) {
      console.log('\n✅ Authentication check working correctly');
      console.log('   The API correctly rejected the request due to missing authentication');
      console.log('   This means the endpoint is properly secured');
    } else if (response.ok) {
      console.log('\n✅ API endpoint working correctly');
      console.log(`   Processed ${data.processedDocuments} documents`);
      console.log(`   Failed ${data.failedDocuments} documents`);
      console.log(`   Created ${data.totalChunks} chunks`);
      console.log(`   Processing time: ${data.processingTime}ms`);
      
      if (data.message) {
        console.log(`   Message: ${data.message}`);
      }
    } else {
      console.log('\n❌ API returned an error');
      console.log(`   Status: ${response.status}`);
      console.log(`   Error: ${data.error || 'Unknown error'}`);
    }

  } catch (error) {
    console.error('❌ Request failed:', error);
    
    if (error instanceof Error) {
      if (error.message.includes('ECONNREFUSED')) {
        console.log('\n💡 Make sure the development server is running:');
        console.log('   npm run dev');
      }
    }
  }
}

// Run the test
if (require.main === module) {
  testQdrantSyncEndpoint()
    .then(() => {
      console.log('\n✅ Endpoint test completed!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n❌ Endpoint test failed:', error.message);
      process.exit(1);
    });
}