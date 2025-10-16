import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { PrismaClient } from '@prisma/client';
import { processDocument, createIngestionPipeline, DocumentMetadata } from '@/lib/qdrant';
import crypto from 'crypto';

const prisma = new PrismaClient();

interface SyncResponse {
  success: boolean;
  totalDocuments: number;
  processedDocuments: number;
  failedDocuments: number;
  totalChunks: number;
  errors: Array<{
    documentId: string;
    filename: string;
    error: string;
  }>;
  processingTime: number;
  message?: string;
}

interface DatabaseDocument {
  id: string;
  originalFilename: string;
  markdownCleaned: string | null;
  title: string | null;
  documentType: string | null;
  year: number | null;
  materialTypes: string | null;
  topics: string | null;
  relevantSegments: string | null;
  isCoreReference: boolean;
}

/**
 * Validate that a document has all required fields for Qdrant sync
 */
function validateDocumentForSync(doc: DatabaseDocument): string[] {
  const issues: string[] = [];

  if (!doc.markdownCleaned) {
    issues.push('Missing cleaned markdown content');
  }

  if (!doc.title) {
    issues.push('Missing document title');
  }

  if (!doc.materialTypes) {
    issues.push('Missing material types');
  }

  try {
    if (doc.materialTypes) {
      const materialTypes = JSON.parse(doc.materialTypes);
      if (!Array.isArray(materialTypes) || materialTypes.length === 0) {
        issues.push('Material types must be a non-empty array');
      }
    }
  } catch {
    issues.push('Invalid material types JSON format');
  }

  return issues;
}

/**
 * Update document sync status in database
 */
async function updateDocumentSyncStatus(
  documentId: string,
  isSuccess: boolean,
  errorMessage?: string
): Promise<void> {
  await prisma.document.update({
    where: { id: documentId },
    data: {
      isQdrantSynced: isSuccess,
      qdrantSyncedErrorMessage: isSuccess ? null : errorMessage,
      updatedAt: new Date()
    }
  });
}

export async function POST() {
  const startTime = Date.now();

  try {
    // Authentication check
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    console.log(`[Qdrant Sync] Starting sync for user: ${session.user.id}`);

    // Initialize the ingestion pipeline
    const pipeline = createIngestionPipeline();
    
    try {
      // Initialize Qdrant collection (create if it doesn't exist)
      await pipeline.initialize();
      console.log(`[Qdrant Sync] Pipeline initialized successfully`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown initialization error';
      console.error(`[Qdrant Sync] Failed to initialize pipeline:`, errorMessage);
      
      return NextResponse.json({
        success: false,
        totalDocuments: 0,
        processedDocuments: 0,
        failedDocuments: 0,
        totalChunks: 0,
        errors: [{ 
          documentId: 'system', 
          filename: 'system', 
          error: `Qdrant initialization failed: ${errorMessage}` 
        }],
        processingTime: Date.now() - startTime,
        message: 'Failed to initialize Qdrant vector database. Please check configuration and connectivity.'
      } as SyncResponse, 
      { status: 503 });
    }

    // Query documents ready for Qdrant sync
    const documentsToSync = await prisma.document.findMany({
      where: {
        userId: session.user.id,
        isQdrantSynced: false,
        status: 'METADATA_EXTRACTED',
        markdownCleaned: {
          not: null
        }
      },
      select: {
        id: true,
        originalFilename: true,
        markdownCleaned: true,
        title: true,
        documentType: true,
        year: true,
        materialTypes: true,
        topics: true,
        relevantSegments: true,
        isCoreReference: true
      },
      // Limit batch size for performance and memory management
      take: 50
    });

    console.log(`[Qdrant Sync] Found ${documentsToSync.length} documents to sync`);

    if (documentsToSync.length === 0) {
      return NextResponse.json({
        success: true,
        totalDocuments: 0,
        processedDocuments: 0,
        failedDocuments: 0,
        totalChunks: 0,
        errors: [],
        processingTime: Date.now() - startTime,
        message: 'No documents found that require Qdrant sync'
      } as SyncResponse);
    }

    // Track sync progress
    let processedDocuments = 0;
    let failedDocuments = 0;
    let totalChunks = 0;
    const errors: Array<{ documentId: string; filename: string; error: string }> = [];

    // Process documents sequentially to avoid overwhelming the system
    for (const doc of documentsToSync) {
      try {
        console.log(`[Qdrant Sync] Processing document: ${doc.originalFilename}`);

        // Validate document has required fields
        const validationIssues = validateDocumentForSync(doc);
        if (validationIssues.length > 0) {
          throw new Error(`Document validation failed: ${validationIssues.join(', ')}`);
        }

        // Generate document ID from original filename hash
        const documentId = crypto.createHash('sha256')
          .update(doc.originalFilename)
          .digest('hex');

        // Convert to DocumentMetadata format
        const metadata: DocumentMetadata = {
          id: documentId,
          title: doc.title || 'Untitled Document',
          filename: doc.originalFilename,
          documentType: (doc.documentType as 'study' | 'overview' | 'guideline' | 'news' | 'other') || 'other',
          year: doc.year,
          materialTypes: doc.materialTypes ? JSON.parse(doc.materialTypes) : [],
          topics: doc.topics ? JSON.parse(doc.topics) : [],
          relevantSegments: doc.relevantSegments ? JSON.parse(doc.relevantSegments) : [],
          isCoreReference: doc.isCoreReference
        };

        const markdownContent = doc.markdownCleaned!;

        // Process document with the full Qdrant pipeline
        const result = await processDocument(markdownContent, metadata, true); // updateMode=true to replace existing

        if (!result.success) {
          throw new Error(result.error || 'Document processing failed');
        }

        // Mark as successfully synced in database
        await updateDocumentSyncStatus(doc.id, true);
        processedDocuments++;
        totalChunks += result.chunksCreated;
        
        console.log(`[Qdrant Sync] Successfully synced: ${doc.originalFilename} (${result.chunksCreated} chunks, ${result.processingTime}ms)`);

      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error(`[Qdrant Sync] Failed to sync ${doc.originalFilename}:`, errorMessage);

        // Update database with error status
        await updateDocumentSyncStatus(doc.id, false, errorMessage);

        // Track error for response
        errors.push({
          documentId: doc.id,
          filename: doc.originalFilename,
          error: errorMessage
        });

        failedDocuments++;
      }

      // Progress logging every 10 documents
      if ((processedDocuments + failedDocuments) % 10 === 0) {
        console.log(`[Qdrant Sync] Progress: ${processedDocuments + failedDocuments}/${documentsToSync.length} documents processed`);
      }

      // Small delay to prevent overwhelming the system
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    const processingTime = Date.now() - startTime;

    console.log(`[Qdrant Sync] Completed in ${processingTime}ms:`);
    console.log(`  - Total documents: ${documentsToSync.length}`);
    console.log(`  - Successfully processed: ${processedDocuments}`);
    console.log(`  - Failed: ${failedDocuments}`);
    console.log(`  - Total chunks created: ${totalChunks}`);

    const response: SyncResponse = {
      success: true,
      totalDocuments: documentsToSync.length,
      processedDocuments,
      failedDocuments,
      totalChunks,
      errors,
      processingTime,
      message: processedDocuments > 0 
        ? `Successfully processed ${processedDocuments} documents and created ${totalChunks} vector embeddings in Qdrant Cloud.`
        : 'No documents were successfully processed'
    };

    return NextResponse.json(response);

  } catch (error) {
    const processingTime = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    console.error('[Qdrant Sync] Critical error:', errorMessage);

    return NextResponse.json(
      {
        success: false,
        totalDocuments: 0,
        processedDocuments: 0,
        failedDocuments: 0,
        totalChunks: 0,
        errors: [{ documentId: 'system', filename: 'system', error: errorMessage }],
        processingTime,
        message: 'Critical error occurred during Qdrant sync'
      } as SyncResponse,
      { status: 500 }
    );
  } finally {
    // Ensure database connection is properly closed
    await prisma.$disconnect();
  }
}