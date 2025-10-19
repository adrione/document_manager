#!/usr/bin/env tsx

/**
 * Test script for the Qdrant Health Check API endpoint
 * 
 * This script demonstrates how to use the health check endpoint
 * and validates its functionality in different scenarios.
 */

// Use Node.js built-in environment variables (loaded by Next.js)

const API_BASE = process.env.NEXTAUTH_URL || 'http://localhost:3000';
const HEALTH_ENDPOINT = `${API_BASE}/api/qdrant/health`;

interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  checks: {
    connection: {
      status: 'pass' | 'fail';
      message: string;
      latency?: number;
      details?: Record<string, any>;
    };
    collection: {
      status: 'pass' | 'fail';
      message: string;
      details?: Record<string, any>;
    };
    configuration: {
      status: 'pass' | 'fail';
      message: string;
      details?: Record<string, any>;
    };
    system: {
      status: 'pass' | 'fail';
      message: string;
      details?: Record<string, any>;
    };
  };
  overall: {
    healthy: number;
    total: number;
    issues: string[];
  };
  uptime?: number;
  version?: string;
}

/**
 * Make a health check request
 */
async function makeHealthRequest(detailed: boolean = false, bypassCache: boolean = false): Promise<{
  response: Response;
  data: HealthResponse;
}> {
  const url = new URL(HEALTH_ENDPOINT);
  
  if (detailed) {
    url.searchParams.set('detailed', 'true');
  }
  
  if (bypassCache) {
    url.searchParams.set('cache', 'false');
  }
  
  console.log(`🔍 Making health check request to: ${url.toString()}`);
  
  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });
  
  const data = await response.json();
  
  return { response, data };
}

/**
 * Display health check results
 */
function displayHealthResults(data: HealthResponse, response: Response) {
  console.log('\n' + '='.repeat(60));
  console.log(`📊 HEALTH CHECK RESULTS`);
  console.log('='.repeat(60));
  
  // Overall status
  const statusEmoji = data.status === 'healthy' ? '✅' : data.status === 'degraded' ? '⚠️' : '❌';
  console.log(`Status: ${statusEmoji} ${data.status.toUpperCase()}`);
  console.log(`Timestamp: ${data.timestamp}`);
  console.log(`HTTP Status: ${response.status}`);
  
  if (response.headers.get('X-Health-Cached')) {
    console.log(`Cached: ${response.headers.get('X-Health-Cached') === 'true' ? '✅' : '❌'}`);
  }
  
  if (data.uptime) {
    const uptimeHours = Math.round(data.uptime / (1000 * 60 * 60) * 100) / 100;
    console.log(`Uptime: ${uptimeHours} hours`);
  }
  
  console.log(`\nOverall Health: ${data.overall.healthy}/${data.overall.total} checks passed`);
  
  // Individual checks
  console.log('\n📋 Individual Checks:');
  console.log('─'.repeat(40));
  
  Object.entries(data.checks).forEach(([checkName, check]) => {
    const checkEmoji = check.status === 'pass' ? '✅' : '❌';
    console.log(`${checkEmoji} ${checkName.toUpperCase()}`);
    console.log(`   Message: ${check.message}`);
    
    if ('latency' in check && check.latency) {
      console.log(`   Latency: ${check.latency}ms`);
    }
    
    if (check.details) {
      console.log(`   Details:`, JSON.stringify(check.details, null, 4));
    }
  });
  
  // Issues
  if (data.overall.issues.length > 0) {
    console.log('\n🚨 Issues Found:');
    console.log('─'.repeat(20));
    data.overall.issues.forEach((issue, index) => {
      console.log(`${index + 1}. ${issue}`);
    });
  }
}

/**
 * Test different health check scenarios
 */
async function runHealthCheckTests() {
  console.log('🏥 QDRANT HEALTH CHECK API TESTER');
  console.log('='.repeat(60));
  
  try {
    // Test 1: Basic health check
    console.log('\n📋 Test 1: Basic Health Check');
    const basicResult = await makeHealthRequest();
    displayHealthResults(basicResult.data, basicResult.response);
    
    // Test 2: Detailed health check
    console.log('\n\n📋 Test 2: Detailed Health Check');
    const detailedResult = await makeHealthRequest(true);
    displayHealthResults(detailedResult.data, detailedResult.response);
    
    // Test 3: Cache test (should be faster)
    console.log('\n\n📋 Test 3: Cached Health Check');
    const startTime = Date.now();
    const cachedResult = await makeHealthRequest();
    const cacheLatency = Date.now() - startTime;
    console.log(`⏱️ Cache test latency: ${cacheLatency}ms`);
    displayHealthResults(cachedResult.data, cachedResult.response);
    
    // Test 4: Cache bypass
    console.log('\n\n📋 Test 4: Cache Bypass Health Check');
    const bypassStartTime = Date.now();
    const bypassResult = await makeHealthRequest(false, true);
    const bypassLatency = Date.now() - bypassStartTime;
    console.log(`⏱️ Bypass test latency: ${bypassLatency}ms`);
    displayHealthResults(bypassResult.data, bypassResult.response);
    
    // Performance comparison
    console.log('\n📈 Performance Comparison:');
    console.log(`Cached request: ${cacheLatency}ms`);
    console.log(`Direct request: ${bypassLatency}ms`);
    console.log(`Cache speedup: ${Math.round((bypassLatency / cacheLatency) * 100) / 100}x`);
    
    console.log('\n✅ All health check tests completed successfully!');
    
  } catch (error) {
    console.error('\n❌ Health check test failed:', error);
    
    if (error instanceof Error) {
      console.error('Error message:', error.message);
      console.error('Stack trace:', error.stack);
    }
    
    // Try to provide helpful debugging information
    console.log('\n🔧 Debugging Information:');
    console.log(`API Base URL: ${API_BASE}`);
    console.log(`Health Endpoint: ${HEALTH_ENDPOINT}`);
    console.log('Environment variables:');
    console.log(`- QDRANT_URL: ${process.env.QDRANT_URL ? '✅ Set' : '❌ Missing'}`);
    console.log(`- QDRANT_API_KEY: ${process.env.QDRANT_API_KEY ? '✅ Set' : '❌ Missing'}`);
    console.log(`- NEXTAUTH_URL: ${process.env.NEXTAUTH_URL ? '✅ Set' : '❌ Missing'}`);
    
    process.exit(1);
  }
}

/**
 * Test unsupported HTTP methods
 */
async function testUnsupportedMethods() {
  console.log('\n\n🚫 Testing Unsupported HTTP Methods');
  console.log('─'.repeat(40));
  
  const methods = ['POST', 'PUT', 'DELETE'];
  
  for (const method of methods) {
    try {
      console.log(`Testing ${method} method...`);
      
      const response = await fetch(HEALTH_ENDPOINT, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'POST' || method === 'PUT' ? JSON.stringify({}) : undefined,
      });
      
      const data = await response.json();
      
      console.log(`${method}: Status ${response.status} - ${data.error || 'Unknown response'}`);
      
      if (response.status !== 405) {
        console.log(`⚠️ Warning: Expected 405 Method Not Allowed, got ${response.status}`);
      }
      
    } catch (error) {
      console.log(`${method}: Error - ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}

// Main execution
if (require.main === module) {
  console.log('Starting Qdrant Health Check API Tests...\n');
  
  runHealthCheckTests()
    .then(() => testUnsupportedMethods())
    .then(() => {
      console.log('\n🎉 All tests completed!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n💥 Test suite failed:', error);
      process.exit(1);
    });
}

export { makeHealthRequest, displayHealthResults };