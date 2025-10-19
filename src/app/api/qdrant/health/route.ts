import { NextResponse } from 'next/server';
import { createIngestionPipeline } from '@/lib/qdrant';
import { getQdrantConfig, getConfigSummary, isQdrantConfigured } from '@/lib/qdrant/config';
import { logSystemEvent } from '@/lib/qdrant/logger';

// Health check response interface
interface HealthCheckResult {
  status: 'pass' | 'fail';
  message: string;
  latency?: number;
  details?: Record<string, unknown>;
}

interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  checks: {
    connection: HealthCheckResult;
    collection: HealthCheckResult;
    configuration: HealthCheckResult;
    system: HealthCheckResult;
  };
  overall: {
    healthy: number;
    total: number;
    issues: string[];
  };
  uptime?: number;
  version?: string;
}

// Cache for health check results (30 seconds)
interface HealthCache {
  timestamp: number;
  result: HealthResponse;
}

let healthCache: HealthCache | null = null;
const CACHE_DURATION = 30 * 1000; // 30 seconds

// Process start time for uptime calculation
const processStartTime = Date.now();

/**
 * Check Qdrant connection health with latency measurement
 */
async function checkConnection(): Promise<HealthCheckResult> {
  const startTime = Date.now();
  
  try {
    const pipeline = createIngestionPipeline();
    const qdrantManager = pipeline.getManager();
    
    // Test basic connectivity by getting collections list
    await qdrantManager.getClient().getCollections();
    
    const latency = Date.now() - startTime;
    
    return {
      status: 'pass',
      message: 'Successfully connected to Qdrant',
      latency,
      details: {
        url: getQdrantConfig().url,
        responseTimeMs: latency
      }
    };
  } catch (error) {
    const latency = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : 'Unknown connection error';
    
    return {
      status: 'fail',
      message: `Connection failed: ${errorMessage}`,
      latency,
      details: {
        error: errorMessage,
        url: getQdrantConfig().url
      }
    };
  }
}

/**
 * Check collection status and configuration
 */
async function checkCollection(): Promise<HealthCheckResult> {
  try {
    const pipeline = createIngestionPipeline();
    const qdrantManager = pipeline.getManager();
    const config = getQdrantConfig();
    
    // Check if collection exists
    const exists = await qdrantManager.collectionExists();
    
    if (!exists) {
      return {
        status: 'fail',
        message: `Collection '${config.collectionName}' does not exist`,
        details: {
          collectionName: config.collectionName,
          exists: false,
          canBeCreated: true
        }
      };
    }
    
    // Get collection information
    const collectionInfo = await qdrantManager.getCollectionInfo();
    const pointCount = collectionInfo.points_count || 0;
    
    return {
      status: 'pass',
      message: `Collection '${config.collectionName}' is healthy`,
      details: {
        collectionName: config.collectionName,
        exists: true,
        pointCount,
        indexedVectorsCount: collectionInfo.indexed_vectors_count || 0,
        vectorsCount: collectionInfo.vectors_count || 0,
        status: collectionInfo.status,
        optimizer: collectionInfo.optimizer_status
      }
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown collection error';
    
    return {
      status: 'fail',
      message: `Collection check failed: ${errorMessage}`,
      details: {
        error: errorMessage
      }
    };
  }
}

/**
 * Check configuration health and completeness
 */
function checkConfiguration(): HealthCheckResult {
  try {
    // Check if Qdrant is configured
    if (!isQdrantConfigured()) {
      return {
        status: 'fail',
        message: 'Qdrant is not configured (missing QDRANT_URL)',
        details: {
          configured: false,
          missingVars: ['QDRANT_URL']
        }
      };
    }
    
    // Get configuration summary
    const configSummary = getConfigSummary();
    
    // Check for configuration errors
    if (configSummary.error) {
      return {
        status: 'fail',
        message: `Configuration error: ${configSummary.error}`,
        details: {
          configured: false,
          error: configSummary.error
        }
      };
    }
    
    // Validate required configuration
    const requiredVars = ['QDRANT_URL'];
    const missingVars: string[] = [];
    
    if (!process.env.QDRANT_URL) missingVars.push('QDRANT_URL');
    
    // Check optional but recommended variables
    const recommendedVars = ['QDRANT_API_KEY'];
    const missingRecommended: string[] = [];
    
    if (!process.env.QDRANT_API_KEY) missingRecommended.push('QDRANT_API_KEY');
    
    if (missingVars.length > 0) {
      return {
        status: 'fail',
        message: `Missing required configuration: ${missingVars.join(', ')}`,
        details: {
          configured: false,
          requiredVars,
          missingVars,
          missingRecommended
        }
      };
    }
    
    return {
      status: 'pass',
      message: 'Configuration is valid and complete',
      details: {
        configured: true,
        hasApiKey: !!configSummary.hasApiKey,
        collectionName: configSummary.collectionName,
        denseModel: configSummary.denseModel,
        denseDimensions: configSummary.denseDimensions,
        sparseModel: configSummary.sparseModel,
        chunkSize: configSummary.chunkSize,
        batchSize: configSummary.batchSize,
        missingRecommended: missingRecommended.length > 0 ? missingRecommended : undefined
      }
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown configuration error';
    
    return {
      status: 'fail',
      message: `Configuration validation failed: ${errorMessage}`,
      details: {
        error: errorMessage
      }
    };
  }
}

/**
 * Check system health and performance metrics
 */
async function checkSystem(): Promise<HealthCheckResult> {
  try {
    const uptime = Date.now() - processStartTime;
    const memUsage = process.memoryUsage();
    
    // Convert bytes to MB for readability
    const memoryDetails = {
      rss: Math.round(memUsage.rss / 1024 / 1024 * 100) / 100, // MB
      heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024 * 100) / 100, // MB
      heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024 * 100) / 100, // MB
      external: Math.round(memUsage.external / 1024 / 1024 * 100) / 100 // MB
    };
    
    // Check if memory usage seems reasonable (< 500MB heap)
    const memoryWarning = memoryDetails.heapUsed > 500;
    
    return {
      status: memoryWarning ? 'fail' : 'pass',
      message: memoryWarning 
        ? `System memory usage is high (${memoryDetails.heapUsed}MB)`
        : 'System is running normally',
      details: {
        uptimeMs: uptime,
        uptimeHours: Math.round(uptime / (1000 * 60 * 60) * 100) / 100,
        memory: memoryDetails,
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        pid: process.pid
      }
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown system error';
    
    return {
      status: 'fail',
      message: `System check failed: ${errorMessage}`,
      details: {
        error: errorMessage
      }
    };
  }
}

/**
 * Perform comprehensive health check
 */
async function performHealthCheck(detailed: boolean = false): Promise<HealthResponse> {
  const timestamp = new Date().toISOString();
  const startTime = Date.now();
  
  try {
    // Run all health checks in parallel for better performance
    const [connectionResult, collectionResult, configurationResult, systemResult] = await Promise.all([
      checkConnection(),
      checkCollection(),
      checkConfiguration(),
      checkSystem()
    ]);
    
    const checks = {
      connection: connectionResult,
      collection: collectionResult,
      configuration: configurationResult,
      system: systemResult
    };
    
    // Calculate overall health status
    const checkResults = Object.values(checks);
    const healthyCount = checkResults.filter(check => check.status === 'pass').length;
    const totalChecks = checkResults.length;
    const failedChecks = checkResults.filter(check => check.status === 'fail');
    
    // Determine overall status
    let overallStatus: 'healthy' | 'degraded' | 'unhealthy';
    
    if (healthyCount === totalChecks) {
      overallStatus = 'healthy';
    } else if (healthyCount >= totalChecks / 2 && !failedChecks.some(check => 
      // Critical failures that make the system unhealthy
      check === connectionResult || check === configurationResult
    )) {
      overallStatus = 'degraded';
    } else {
      overallStatus = 'unhealthy';
    }
    
    // Collect issues
    const issues = failedChecks.map(check => check.message);
    
    const healthResponse: HealthResponse = {
      status: overallStatus,
      timestamp,
      checks,
      overall: {
        healthy: healthyCount,
        total: totalChecks,
        issues
      },
      uptime: Date.now() - processStartTime,
      version: process.env.npm_package_version || 'unknown'
    };
    
    // Remove detailed information if not requested
    if (!detailed) {
      Object.values(checks).forEach(check => {
        delete check.details;
      });
    }
    
    // Log health check completion
    const duration = Date.now() - startTime;
    await logSystemEvent('health_check_completed', {
      status: overallStatus,
      duration,
      healthyChecks: healthyCount,
      totalChecks,
      issues: issues.length
    });
    
    return healthResponse;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown health check error';
    
    await logSystemEvent('health_check_error', {
      error: errorMessage,
      duration: Date.now() - startTime
    });
    
    // Return minimal unhealthy response
    return {
      status: 'unhealthy',
      timestamp,
      checks: {
        connection: { status: 'fail', message: 'Health check failed' },
        collection: { status: 'fail', message: 'Health check failed' },
        configuration: { status: 'fail', message: 'Health check failed' },
        system: { status: 'fail', message: `Health check error: ${errorMessage}` }
      },
      overall: {
        healthy: 0,
        total: 4,
        issues: [`Health check system error: ${errorMessage}`]
      }
    };
  }
}

/**
 * GET /api/qdrant/health
 * Health check endpoint for Qdrant system monitoring
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const detailed = url.searchParams.get('detailed') === 'true';
    const bypassCache = url.searchParams.get('cache') === 'false';
    
    // Check cache first (unless bypassed)
    if (!bypassCache && healthCache && (Date.now() - healthCache.timestamp) < CACHE_DURATION) {
      const cachedResult = healthCache.result;
      
      // Remove details if not requested
      if (!detailed && cachedResult.checks) {
        Object.values(cachedResult.checks).forEach(check => {
          delete check.details;
        });
      }
      
      // Add cache header
      return NextResponse.json(cachedResult, {
        headers: {
          'Cache-Control': 'public, max-age=30',
          'X-Health-Cached': 'true'
        }
      });
    }
    
    // Perform health check
    const healthResult = await performHealthCheck(detailed);
    
    // Update cache
    healthCache = {
      timestamp: Date.now(),
      result: healthResult
    };
    
    // Determine HTTP status code based on health
    let statusCode = 200;
    if (healthResult.status === 'unhealthy') {
      statusCode = 503; // Service Unavailable
    }
    
    // Set appropriate headers
    const headers = new Headers({
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=30',
      'X-Health-Cached': 'false'
    });
    
    return NextResponse.json(healthResult, { 
      status: statusCode,
      headers 
    });
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    await logSystemEvent('health_endpoint_error', {
      error: errorMessage
    });
    
    // Return minimal error response
    const errorResponse: HealthResponse = {
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      checks: {
        connection: { status: 'fail', message: 'Endpoint error' },
        collection: { status: 'fail', message: 'Endpoint error' },
        configuration: { status: 'fail', message: 'Endpoint error' },
        system: { status: 'fail', message: `Endpoint error: ${errorMessage}` }
      },
      overall: {
        healthy: 0,
        total: 4,
        issues: [`Health endpoint error: ${errorMessage}`]
      }
    };
    
    return NextResponse.json(errorResponse, { status: 500 });
  }
}

// Handle unsupported methods
export async function POST() {
  return NextResponse.json(
    { error: 'Method not allowed. Use GET for health checks.' },
    { status: 405 }
  );
}

export async function PUT() {
  return NextResponse.json(
    { error: 'Method not allowed. Use GET for health checks.' },
    { status: 405 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    { error: 'Method not allowed. Use GET for health checks.' },
    { status: 405 }
  );
}