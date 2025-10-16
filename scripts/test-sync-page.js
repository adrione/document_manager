#!/usr/bin/env node

/**
 * Test script to verify the Sync page functionality
 * This script simulates the API calls that the sync page makes
 */

const https = require('https');
const http = require('http');

const BASE_URL = 'http://localhost:3000';

async function makeRequest(path, method = 'GET', data = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const client = url.protocol === 'https:' ? https : http;
    
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Content-Type': 'application/json',
      }
    };

    const req = client.request(options, (res) => {
      let responseData = '';
      
      res.on('data', (chunk) => {
        responseData += chunk;
      });
      
      res.on('end', () => {
        try {
          const parsed = JSON.parse(responseData);
          resolve({
            status: res.statusCode,
            data: parsed,
            headers: res.headers
          });
        } catch (e) {
          resolve({
            status: res.statusCode,
            data: responseData,
            headers: res.headers
          });
        }
      });
    });

    req.on('error', (error) => {
      reject(error);
    });

    if (data) {
      req.write(JSON.stringify(data));
    }

    req.end();
  });
}

async function testSyncAPI() {
  console.log('🧪 Testing Qdrant Sync API...\n');

  try {
    // Test 1: Check if API endpoint exists
    console.log('1. Testing API endpoint availability...');
    const syncResponse = await makeRequest('/api/qdrant/sync', 'POST');
    
    console.log(`   Status: ${syncResponse.status}`);
    if (syncResponse.status === 401) {
      console.log('   ✅ API endpoint exists (401 - authentication required)');
    } else if (syncResponse.status === 200 || syncResponse.status === 503) {
      console.log('   ✅ API endpoint exists and responding');
      console.log('   Response:', JSON.stringify(syncResponse.data, null, 2));
    } else {
      console.log('   ❌ Unexpected response status');
      console.log('   Response:', JSON.stringify(syncResponse.data, null, 2));
    }

    // Test 2: Check Qdrant health endpoint
    console.log('\n2. Testing Qdrant health endpoint...');
    const healthResponse = await makeRequest('/api/qdrant/health');
    console.log(`   Status: ${healthResponse.status}`);
    if (healthResponse.status === 200) {
      console.log('   ✅ Health endpoint working');
      console.log('   Response:', JSON.stringify(healthResponse.data, null, 2));
    } else {
      console.log('   ⚠️  Health endpoint response:', JSON.stringify(healthResponse.data, null, 2));
    }

    // Test 3: Check sync page accessibility
    console.log('\n3. Testing sync page accessibility...');
    const pageResponse = await makeRequest('/app/sync');
    console.log(`   Status: ${pageResponse.status}`);
    if (pageResponse.status === 200) {
      console.log('   ✅ Sync page accessible');
    } else {
      console.log('   ❌ Sync page not accessible');
      console.log('   Response:', pageResponse.data);
    }

    console.log('\n🎉 Test completed!');
    console.log('\nNext steps:');
    console.log('1. Visit http://localhost:3000/app/sync to test the UI');
    console.log('2. Click "Sync with Qdrant" to test the full flow');
    console.log('3. Check browser console for any client-side errors');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.log('\nMake sure the development server is running:');
    console.log('npm run dev');
  }
}

// Run the test
if (require.main === module) {
  testSyncAPI();
}

module.exports = { testSyncAPI };