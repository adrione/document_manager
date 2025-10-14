import { NextRequest, NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface LlamaWebhookPayload {
  job_id?: string;      // Job ID from LlamaCloud
  txt: string;          // Raw text
  md: string;           // Markdown text  
  json: {
    pages: Array<{
      page: number;
      text: string;
      md: string;
      images?: Array<{
        name: string;
        width: number;
        height: number;
        x: number;
        y: number;
      }>;
    }>;
  };
  images: string[];     // List of image filenames
}

// Webhook results are now stored directly in the database

export async function POST(request: NextRequest) {
  try {
    const payload: LlamaWebhookPayload = await request.json();
    
    // Get job ID from payload, URL params, or headers
    const url = new URL(request.url);
    const jobId = payload.job_id || 
                  url.searchParams.get('job_id') || 
                  request.headers.get('x-job-id');
    
    if (!jobId) {
      console.error('Webhook missing job ID', payload);
      return NextResponse.json({ error: 'Missing job ID' }, { status: 400 });
    }
    
    // Extract markdown content
    let markdown = '';
    if (payload.md) {
      markdown = payload.md;
    } else if (payload.txt) {
      markdown = payload.txt;
    } else if (payload.json?.pages) {
      // Combine all pages into single markdown
      markdown = payload.json.pages
        .sort((a, b) => a.page - b.page)
        .map(page => page.md || page.text)
        .join('\n\n');
    }

    // Estimate token count (rough approximation)
    const tokens = Math.ceil(markdown.length / 4);
    const costEstimate = tokens * 0.0001; // Rough cost estimate

    // Find the document by jobId and update it
    const document = await prisma.document.findFirst({
      where: { jobId: jobId }
    });

    if (!document) {
      console.error(`No document found for job ID: ${jobId}`);
      return NextResponse.json({ error: 'Document not found for job ID' }, { status: 404 });
    }

    // Update the document with the parsed content
    await prisma.document.update({
      where: { id: document.id },
      data: {
        markdown,
        parseTokens: tokens,
        parseCostEstimate: costEstimate,
        status: 'PARSED',
        updatedAt: new Date()
      }
    });

    console.log(`✅ Webhook received for job ${jobId}, updated document ${document.id} with ${tokens} tokens of content`);

    // Automatically extract metadata after storing markdown
    console.log(`🤖 Starting automatic metadata extraction for document ${document.id}...`);
    
    try {
      // Import the OpenAI client
      const { getOpenAIClient } = await import('@/lib/openai');
      
      // Get the user for the metadata extraction
      const user = await prisma.user.findUnique({
        where: { id: document.userId }
      });

      if (!user) {
        console.error(`❌ User not found for document ${document.id}, skipping metadata extraction`);
        return NextResponse.json({ success: true });
      }

      const openaiClient = getOpenAIClient();
      const extractionResult = await openaiClient.extractMetadata(markdown, user.id);

      if (extractionResult.success) {
        // Update document with extracted metadata
        await prisma.document.update({
          where: { id: document.id },
          data: {
            title: extractionResult.metadata.title,
            materialType: extractionResult.metadata.material_type,
            materialTypeCustom: extractionResult.metadata.material_type_custom,
            documentType: extractionResult.metadata.document_type,
            year: extractionResult.metadata.year,
            relevantSegments: JSON.stringify(extractionResult.metadata.relevant_segments),
            relevantSegmentsCustom: extractionResult.metadata.relevant_segments_custom ? JSON.stringify(extractionResult.metadata.relevant_segments_custom) : null,
            topics: JSON.stringify(extractionResult.metadata.topics),
            topicsCustom: extractionResult.metadata.topics_custom ? JSON.stringify(extractionResult.metadata.topics_custom) : null,
            isCoreReference: extractionResult.metadata.is_core_reference,
            status: 'METADATA_EXTRACTED',
            updatedAt: new Date()
          }
        });

        console.log(`✅ Metadata automatically extracted for document ${document.id}: "${extractionResult.metadata.title}"`);
      } else {
        console.error(`❌ Metadata extraction failed for document ${document.id}:`, extractionResult.errors);
        // Keep status as PARSED if metadata extraction fails
      }

    } catch (metadataError) {
      console.error(`❌ Error during automatic metadata extraction for document ${document.id}:`, metadataError);
      // Don't fail the webhook if metadata extraction fails - document is still successfully parsed
    }

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Webhook processing error:', error);
    
    // Try to update the document with error status if possible
    if (jobId) {
      try {
        const document = await prisma.document.findFirst({
          where: { jobId: jobId }
        });
        
        if (document) {
          await prisma.document.update({
            where: { id: document.id },
            data: {
              status: 'ERROR',
              errorMessage: error instanceof Error ? error.message : 'Unknown error during parsing',
              updatedAt: new Date()
            }
          });
        }
      } catch (updateError) {
        console.error('Failed to update document with error status:', updateError);
      }
    }
    
    return NextResponse.json(
      { error: 'Failed to process webhook' },
      { status: 500 }
    );
  }
}