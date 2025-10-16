# Qdrant Sync API Endpoint

## Overview

The Qdrant Sync API endpoint (`POST /api/qdrant/sync`) is responsible for syncing documents from the database to the Qdrant vector database for semantic search capabilities.

## Endpoint Details

- **URL**: `/api/qdrant/sync`
- **Method**: `POST`
- **Authentication**: Required (session-based)
- **Content-Type**: `application/json`

## Request

### Headers
```
Content-Type: application/json
Cookie: next-auth.session-token=<session_token>
```

### Body
No request body required - the endpoint automatically processes all eligible documents for the authenticated user.

## Response Format

### Success Response (200 OK)
```typescript
{
  "success": boolean,
  "totalDocuments": number,
  "processedDocuments": number,
  "failedDocuments": number,
  "totalChunks": number,
  "errors": Array<{
    documentId: string,
    filename: string,
    error: string
  }>,
  "processingTime": number,
  "message"?: string
}
```

### Error Responses

#### 401 Unauthorized
```json
{
  "error": "Unauthorized"
}
```

#### 503 Service Unavailable
```json
{
  "success": false,
  "totalDocuments": 0,
  "processedDocuments": 0,
  "failedDocuments": 0,
  "totalChunks": 0,
  "errors": [{
    "documentId": "system",
    "filename": "system",
    "error": "Qdrant is not configured or unavailable. Please set QDRANT_URL environment variable."
  }],
  "processingTime": number,
  "message": "Qdrant vector database is not properly configured. Please configure QDRANT_URL environment variable and ensure Qdrant is running."
}
```

#### 500 Internal Server Error
```json
{
  "success": false,
  "totalDocuments": 0,
  "processedDocuments": 0,
  "failedDocuments": 0,
  "totalChunks": 0,
  "errors": [{
    "documentId": "system",
    "filename": "system",
    "error": "Error description"
  }],
  "processingTime": number,
  "message": "Critical error occurred during Qdrant sync"
}
```

## Document Selection Criteria

The endpoint automatically selects documents that meet ALL of the following criteria:

1. **User Ownership**: `userId` matches the authenticated user
2. **Sync Status**: `isQdrantSynced = false`
3. **Processing Status**: `status = 'METADATA_EXTRACTED'`
4. **Content Available**: `markdownCleaned` is not null
5. **Batch Limit**: Maximum 50 documents per sync operation

## Document Validation

Each selected document is validated for required fields:

- ✅ **Cleaned Markdown**: Must have `markdownCleaned` content
- ✅ **Title**: Must have a document `title`
- ✅ **Material Types**: Must have valid `materialTypes` JSON array
- ✅ **Valid JSON**: All JSON fields must be parseable
- ✅ **Non-empty Arrays**: Arrays like `materialTypes` must have at least one element

## Processing Pipeline

### 1. Authentication Check
Verifies the user is properly authenticated using NextAuth session.

### 2. Qdrant Health Check
Verifies Qdrant is available and properly configured.

### 3. Document Query
Fetches eligible documents from the database with appropriate filters.

### 4. Document Processing
For each eligible document:
1. **Validation**: Checks all required fields are present and valid
2. **ID Generation**: Creates SHA-256 hash of `originalFilename` as document ID
3. **Metadata Conversion**: Converts database format to Qdrant format
4. **Content Processing**: Prepares markdown content for vectorization
5. **Qdrant Operations**: Upserts document to Qdrant collection
6. **Database Update**: Updates sync status in database

### 5. Progress Tracking
- Logs progress every 10 documents processed
- Maintains counters for success/failure rates
- Collects detailed error information

### 6. Response Generation
Returns comprehensive statistics and error details.

## Database Updates

### Successful Sync
```sql
UPDATE Document SET 
  isQdrantSynced = true,
  qdrantSyncedErrorMessage = NULL,
  updatedAt = NOW()
WHERE id = ?
```

### Failed Sync
```sql
UPDATE Document SET 
  isQdrantSynced = false,
  qdrantSyncedErrorMessage = ?,
  updatedAt = NOW()
WHERE id = ?
```

## Document ID Generation

Documents are identified in Qdrant using a SHA-256 hash of their `originalFilename`:

```typescript
const documentId = crypto.createHash('sha256')
  .update(document.originalFilename)
  .digest('hex');
```

This ensures:
- ✅ Consistent IDs across sync operations
- ✅ Unique identification per document
- ✅ No dependency on database primary keys
- ✅ Collision resistance

## Performance Characteristics

### Batch Processing
- **Batch Size**: Limited to 50 documents per request
- **Memory Management**: Sequential processing prevents memory overflow
- **Concurrency**: Single-threaded to prevent overwhelming Qdrant
- **Timeout Protection**: Built-in delays between document processing

### Typical Performance
- **Small Documents** (< 10KB): ~100-200ms per document
- **Medium Documents** (10-100KB): ~200-500ms per document
- **Large Documents** (> 100KB): ~500-1000ms per document
- **Network Latency**: +50-100ms for Qdrant operations

## Error Handling

### Document-Level Errors
Individual document failures don't stop the batch process:
- **Validation Errors**: Missing required fields
- **JSON Parse Errors**: Invalid metadata format
- **Qdrant Errors**: Vector database operation failures
- **Network Errors**: Connection issues with Qdrant

### System-Level Errors
Critical errors that stop the entire process:
- **Authentication Failures**: Invalid or missing session
- **Database Errors**: Connection or query failures
- **Configuration Errors**: Missing environment variables

## Environment Configuration

### Required Environment Variables
```env
# Qdrant Configuration
QDRANT_URL=http://localhost:6333
QDRANT_API_KEY=your-api-key  # Optional for local deployments

# Database Configuration (already configured)
DATABASE_URL=file:./dev.db

# Authentication (already configured)
NEXTAUTH_SECRET=your-secret
NEXTAUTH_URL=http://localhost:3000
```

### Development vs Production
- **Development**: Uses stub Qdrant implementation if not configured
- **Production**: Requires fully configured Qdrant instance

## Usage Examples

### Frontend Integration (React)
```typescript
const syncDocuments = async () => {
  try {
    const response = await fetch('/api/qdrant/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      }
    });

    const result = await response.json();

    if (result.success) {
      console.log(`Synced ${result.processedDocuments} documents`);
      console.log(`Created ${result.totalChunks} chunks`);
    } else {
      console.error('Sync failed:', result.errors);
    }
  } catch (error) {
    console.error('Request failed:', error);
  }
};
```

### cURL Example
```bash
curl -X POST http://localhost:3001/api/qdrant/sync \
  -H "Content-Type: application/json" \
  -H "Cookie: next-auth.session-token=your-session-token"
```

## Monitoring and Logging

### Console Logging
The endpoint provides detailed console logging:
```
[Qdrant Sync] Starting sync for user: cm1234567890
[Qdrant Sync] Found 3 documents to sync
[Qdrant Sync] Processing document: research-paper.pdf
[Qdrant Sync] Successfully synced: research-paper.pdf (stub implementation)
[Qdrant Sync] Progress: 10/25 documents processed
[Qdrant Sync] Completed in 5432ms:
  - Total documents: 25
  - Successfully processed: 23
  - Failed: 2
  - Total chunks created: 145
```

### Error Logging
Failed operations are logged with full context:
```
[Qdrant Sync] Failed to sync document.pdf: Document validation failed: Missing material types
```

## Testing

### Unit Tests
Run the test suite to verify endpoint functionality:
```bash
npx tsx scripts/test-qdrant-sync-api.ts
```

### Integration Tests
Test the actual HTTP endpoint:
```bash
npx tsx scripts/test-qdrant-sync-endpoint.ts
```

### Manual Testing
1. Start the development server: `npm run dev`
2. Ensure you have documents with `METADATA_EXTRACTED` status
3. Use a tool like Postman or curl to test the endpoint
4. Check database for updated sync status

## Troubleshooting

### Common Issues

#### "No documents found that require Qdrant sync"
- **Cause**: No documents meet the selection criteria
- **Solution**: 
  1. Upload documents
  2. Process them through metadata extraction
  3. Ensure they have cleaned markdown content

#### "Qdrant is not configured or unavailable"
- **Cause**: Missing `QDRANT_URL` environment variable
- **Solution**: Set up Qdrant instance and configure environment variables

#### "Document validation failed"
- **Cause**: Documents missing required metadata fields
- **Solution**: Re-run metadata extraction on problematic documents

#### High processing times
- **Cause**: Large documents or network latency
- **Solution**: 
  1. Process smaller batches
  2. Optimize network connection to Qdrant
  3. Consider chunking strategy optimization

## Security Considerations

### Authentication
- ✅ Session-based authentication required
- ✅ User isolation (only processes own documents)
- ✅ No public access allowed

### Data Protection
- ✅ Document content stays within secure boundaries
- ✅ No sensitive data in logs
- ✅ Proper error message sanitization

### Rate Limiting
- ✅ Built-in batch size limits (50 documents)
- ✅ Sequential processing prevents resource abuse
- ✅ Processing delays prevent overwhelming downstream services

## Future Enhancements

### Planned Features
- [ ] Real-time progress updates via WebSocket
- [ ] Resumable sync operations
- [ ] Advanced chunking strategies
- [ ] Parallel processing for large batches
- [ ] Sync scheduling and automation
- [ ] Detailed analytics and metrics
- [ ] Document versioning support