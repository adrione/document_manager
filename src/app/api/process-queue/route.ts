import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { PrismaClient } from '@prisma/client';
import { promises as fs } from 'fs';
import path from 'path';
import { getLlamaClient } from '@/lib/llama';

const prisma = new PrismaClient();

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get ALL documents to process (status = 'UPLOADED')
    const documents = await prisma.document.findMany({
      where: {
        userId: session.user.id,
        status: 'UPLOADED'
      },
      orderBy: {
        createdAt: 'asc'
      }
    });

    // No documents to process
    if (documents.length === 0) {
      return NextResponse.json({
        success: true,
        processed: 0,
        message: 'No documents in queue'
      });
    }

    console.log(`🔄 Processing ${documents.length} documents in parallel...`);

    // Build webhook URL
    const protocol = request.headers.get('x-forwarded-proto') || 'http';
    const host = request.headers.get('host');
    const isLocalhost = host?.includes('localhost') || host?.includes('127.0.0.1');
    
    const webhookUrl = !isLocalhost && process.env.NODE_ENV === 'production' 
      ? `${protocol}://${host}/api/webhook/llamacloud` 
      : undefined;

    const llamaClient = getLlamaClient();
    const uploadsDir = path.join(process.cwd(), 'uploads');

    // Process all documents in parallel
    const results = await Promise.allSettled(
      documents.map(async (document) => {
        try {
          // Update status to PARSING
          await prisma.document.update({
            where: { id: document.id },
            data: { status: 'PARSING' }
          });

          // Read file from disk
          const filePath = path.join(uploadsDir, document.filename);
          const fileBuffer = await fs.readFile(filePath);
          const base64File = fileBuffer.toString('base64');

          // Submit to LlamaParse
          let result;
          try {
            result = await llamaClient.parseDocument({
              file: base64File,
              filename: document.originalFilename,
              webhook_url: webhookUrl
            });
          } catch (error) {
            // Retry without webhook if needed
            if (error instanceof Error && error.message.includes('webhook_url')) {
              result = await llamaClient.parseDocument({
                file: base64File,
                filename: document.originalFilename,
                webhook_url: undefined
              });
            } else {
              throw error;
            }
          }

          // Update with job ID for async processing
          if ('id' in result && 'status' in result) {
            await prisma.document.update({
              where: { id: document.id },
              data: {
                jobId: result.id,
                status: 'PARSING'
              }
            });
            console.log(`⏳ Document ${document.id} submitted (job: ${result.id})`);
          } else {
            // Sync response - update immediately
            await prisma.document.update({
              where: { id: document.id },
              data: {
                markdown: result.markdown,
                parseTokens: result.tokens,
                parseCostEstimate: result.costEstimate,
                status: 'PARSED'
              }
            });
            console.log(`✅ Document ${document.id} parsed synchronously`);
          }

          return { success: true, documentId: document.id };
        } catch (error) {
          // Mark as error
          await prisma.document.update({
            where: { id: document.id },
            data: {
              status: 'ERROR',
              errorMessage: error instanceof Error ? error.message : 'Unknown error'
            }
          });
          console.error(`❌ Failed to process ${document.id}:`, error);
          return { success: false, documentId: document.id, error };
        }
      })
    );

    const successful = results.filter(r => r.status === 'fulfilled').length;
    const failed = results.filter(r => r.status === 'rejected').length;

    console.log(`✅ Submitted ${successful} documents, ${failed} failed`);

    return NextResponse.json({
      success: true,
      processed: successful,
      failed,
      total: documents.length
    });

  } catch (error) {
    console.error('Process queue error:', error);
    return NextResponse.json(
      { error: 'Failed to process queue' },
      { status: 500 }
    );
  }
}
