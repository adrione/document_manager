# Qdrant Health Check API

The Qdrant Health Check API provides comprehensive monitoring capabilities for the Qdrant vector database system. It performs real-time health checks across multiple system components and provides detailed status information for monitoring and debugging.

## Endpoint

```
GET /api/qdrant/health
```

## Features

- **Comprehensive Monitoring**: Checks connection, collection, configuration, and system health
- **Intelligent Status**: Returns `healthy`, `degraded`, or `unhealthy` based on check results
- **Performance Optimized**: 30-second caching to reduce system load
- **Detailed Diagnostics**: Optional verbose mode with detailed system information
- **Proper HTTP Status Codes**: Returns 503 for unhealthy systems, 200 for healthy/degraded
- **Memory Monitoring**: Tracks system resource usage
- **Configuration Validation**: Verifies all required environment variables

## Query Parameters

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `detailed` | boolean | `false` | Include detailed diagnostic information |
| `cache` | boolean | `true` | Use cached results (set to `false` to bypass cache) |

## Response Format

```typescript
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

interface HealthCheckResult {
  status: 'pass' | 'fail';
  message: string;
  latency?: number;
  details?: Record<string, any>;
}
```

## Health Check Categories

### 1. Connection Health
- Tests Qdrant server connectivity
- Measures response latency
- Validates API authentication
- Checks network accessibility

### 2. Collection Status
- Verifies collection existence
- Validates collection configuration
- Reports point count and indexing status
- Checks optimizer status

### 3. Configuration Health
- Validates environment variables
- Checks for missing required configuration
- Verifies model configurations
- Reports configuration completeness

### 4. System Status
- Monitors memory usage
- Tracks process uptime
- Reports system metrics
- Checks performance indicators

## Status Determination

### Healthy ✅
All checks pass successfully. System is fully operational.

### Degraded ⚠️
- Some non-critical checks fail
- System is operational but with limitations
- Collection missing but can be created
- High memory usage warnings

### Unhealthy ❌
Critical failures detected:
- Cannot connect to Qdrant
- Missing required configuration
- Multiple system failures

## Usage Examples

### Basic Health Check
```bash
curl http://localhost:3000/api/qdrant/health
```

### Detailed Health Check
```bash
curl "http://localhost:3000/api/qdrant/health?detailed=true"
```

### Bypass Cache
```bash
curl "http://localhost:3000/api/qdrant/health?cache=false"
```

### Example Response (Healthy)
```json
{
  "status": "healthy",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "checks": {
    "connection": {
      "status": "pass",
      "message": "Successfully connected to Qdrant",
      "latency": 45
    },
    "collection": {
      "status": "pass",
      "message": "Collection 'document_chunks' is healthy"
    },
    "configuration": {
      "status": "pass",
      "message": "Configuration is valid and complete"
    },
    "system": {
      "status": "pass",
      "message": "System is running normally"
    }
  },
  "overall": {
    "healthy": 4,
    "total": 4,
    "issues": []
  },
  "uptime": 3600000,
  "version": "1.0.0"
}
```

### Example Response (Unhealthy)
```json
{
  "status": "unhealthy",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "checks": {
    "connection": {
      "status": "fail",
      "message": "Connection failed: ECONNREFUSED",
      "latency": 5000
    },
    "collection": {
      "status": "fail",
      "message": "Collection check failed: Connection timeout"
    },
    "configuration": {
      "status": "pass",
      "message": "Configuration is valid and complete"
    },
    "system": {
      "status": "pass",
      "message": "System is running normally"
    }
  },
  "overall": {
    "healthy": 2,
    "total": 4,
    "issues": [
      "Connection failed: ECONNREFUSED",
      "Collection check failed: Connection timeout"
    ]
  }
}
```

## HTTP Status Codes

| Status Code | Description |
|-------------|-------------|
| 200 | Healthy or Degraded system |
| 405 | Method Not Allowed (only GET supported) |
| 500 | Health check system error |
| 503 | Unhealthy system (Service Unavailable) |

## Caching

The health check endpoint implements intelligent caching:

- **Cache Duration**: 30 seconds
- **Performance**: Cached responses are ~10x faster
- **Cache Headers**: Includes `X-Health-Cached` header
- **Bypass Option**: Use `?cache=false` to force fresh check

## Monitoring Integration

### Prometheus Metrics
The endpoint can be integrated with monitoring systems:

```yaml
# prometheus.yml
scrape_configs:
  - job_name: 'qdrant-health'
    static_configs:
      - targets: ['localhost:3000']
    metrics_path: '/api/qdrant/health'
    scrape_interval: 30s
```

### Docker Health Check
```dockerfile
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD curl -f http://localhost:3000/api/qdrant/health || exit 1
```

### Kubernetes Probe
```yaml
livenessProbe:
  httpGet:
    path: /api/qdrant/health
    port: 3000
  initialDelaySeconds: 30
  periodSeconds: 30
readinessProbe:
  httpGet:
    path: /api/qdrant/health
    port: 3000
  initialDelaySeconds: 5
  periodSeconds: 10
```

## Testing

Use the included test script to validate the health check endpoint:

```bash
npm run tsx scripts/test-health-endpoint.ts
```

The test script will:
- Perform basic and detailed health checks
- Test caching functionality
- Validate performance improvements
- Test unsupported HTTP methods
- Provide debugging information

## Security Considerations

- **Public Endpoint**: No authentication required for monitoring
- **Sensitive Data**: Configuration details sanitized in responses
- **Rate Limiting**: Consider implementing rate limiting for production
- **Information Disclosure**: Detailed mode may expose system information

## Environment Variables

Required:
- `QDRANT_URL`: Qdrant server URL

Recommended:
- `QDRANT_API_KEY`: Qdrant authentication key
- `QDRANT_COLLECTION_NAME`: Collection name (defaults to 'document_chunks')

## Troubleshooting

### Connection Failures
- Verify `QDRANT_URL` is correct and accessible
- Check network connectivity and firewall rules
- Validate API key if authentication is enabled

### Collection Issues
- Collection missing: Will be marked as degraded (can be created)
- Configuration mismatch: Check vector dimensions and models
- Permission issues: Verify API key has required permissions

### Configuration Errors
- Missing variables: Check all required environment variables
- Invalid values: Verify URL formats and numeric values
- Model configuration: Ensure embedding models are available

### High Memory Usage
- Monitor heap usage in system checks
- Consider increasing Node.js memory limits
- Check for memory leaks in application code

## Performance Notes

- Health checks run in parallel for optimal performance
- Caching reduces load on Qdrant server
- Individual check timeouts prevent hanging
- Minimal impact on system performance during checks