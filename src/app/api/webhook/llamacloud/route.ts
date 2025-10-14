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
  let jobId: string | null = null;
  
  try {
    const payload: LlamaWebhookPayload = await request.json();
    
    // Get job ID from payload, URL params, or headers
    const url = new URL(request.url);
    jobId = payload.job_id || 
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
    console.log(`📄 Original markdown (${markdown.length} chars) stored in database for document ${document.id}`);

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
        // Update document with extracted metadata and cleaned markdown
        await prisma.document.update({
          where: { id: document.id },
          data: {
            title: extractionResult.metadata.title,
            materialTypes: JSON.stringify(extractionResult.metadata.material_types),
            materialTypesCustom: extractionResult.metadata.material_types_custom ? JSON.stringify(extractionResult.metadata.material_types_custom) : null,
            documentType: extractionResult.metadata.document_type,
            year: extractionResult.metadata.year,
            relevantSegments: JSON.stringify(extractionResult.metadata.relevant_segments),
            relevantSegmentsCustom: extractionResult.metadata.relevant_segments_custom ? JSON.stringify(extractionResult.metadata.relevant_segments_custom) : null,
            topics: JSON.stringify(extractionResult.metadata.topics),
            topicsCustom: extractionResult.metadata.topics_custom ? JSON.stringify(extractionResult.metadata.topics_custom) : null,
            isCoreReference: extractionResult.metadata.is_core_reference,
            markdownCleaned: extractionResult.cleanedMarkdown, // Store cleaned markdown
            status: 'METADATA_EXTRACTED',
            updatedAt: new Date()
          }
        });

        console.log(`✅ Metadata automatically extracted for document ${document.id}: "${extractionResult.metadata.title}"`);
        console.log(`📋 Database updated for document ${document.id} with metadata and cleaned content`);

        // Automatically save both versions to local storage
        console.log(`💾 Starting auto-save for document ${document.id} - "${document.originalFilename}"`);
        console.log(`📊 Content sizes - Original: ${markdown?.length || 0} chars, Cleaned: ${extractionResult.cleanedMarkdown?.length || 0} chars`);
        
        try {
          const { getLocalStorageClient } = await import('@/lib/localStorage');
          const storageClient = getLocalStorageClient();
          
          const filename = document.filename || document.originalFilename || `document-${Date.now()}`;
          console.log(`📝 Using filename: "${filename}" for auto-save`);
          
          const saveResults = [];
          
          // Save original markdown
          if (markdown && markdown.trim().length > 0) {
            console.log(`📄 Saving original markdown (${markdown.length} chars) to /documents/original/`);
            try {
              const originalResult = await storageClient.saveMarkdown({
                markdown: markdown,
                filename: filename,
                subfolder: 'original'
              });
              console.log(`✅ Original markdown saved successfully: ${originalResult.filePath}`);
              saveResults.push(`Original: ${originalResult.fileName}`);
            } catch (error) {
              console.error(`❌ Failed to save original markdown:`, error);
              saveResults.push(`Original: FAILED`);
            }
          } else {
            console.log(`⚠️  Skipping original save - no content available`);
          }
          
          // Save cleaned markdown  
          if (extractionResult.cleanedMarkdown && extractionResult.cleanedMarkdown.trim().length > 0) {
            console.log(`🧹 Saving cleaned markdown (${extractionResult.cleanedMarkdown.length} chars) to /documents/cleaned/`);
            try {
              const cleanedResult = await storageClient.saveMarkdown({
                markdown: extractionResult.cleanedMarkdown,
                filename: filename,
                subfolder: 'cleaned' 
              });
              console.log(`✅ Cleaned markdown saved successfully: ${cleanedResult.filePath}`);
              saveResults.push(`Cleaned: ${cleanedResult.fileName}`);
            } catch (error) {
              console.error(`❌ Failed to save cleaned markdown:`, error);
              saveResults.push(`Cleaned: FAILED`);
            }
          } else {
            console.log(`⚠️  Skipping cleaned save - no content available`);
          }
          
          console.log(`🎉 Auto-save process completed for document ${document.id}`);
          console.log(`📁 Files saved: [${saveResults.join(', ')}]`);
          
        } catch (autoSaveError) {
          console.error(`❌ Auto-save process failed for document ${document.id}:`, autoSaveError);
          // Don't fail the extraction if auto-save fails
        }

        // Update metadata_custom table with new values
        console.log(`🔄 Updating metadata_custom table with new values...`);
        
        try {
          const { processMetadataMaterials, upsertCustomMetadata, getCustomTypeCounts } = await import('@/lib/dynamic-values');
          
          // Update materials (both enum and custom)
          await processMetadataMaterials(
            extractionResult.metadata.material_types,
            extractionResult.metadata.material_types_custom
          );
          
          // Log materials
          if (extractionResult.metadata.material_types && extractionResult.metadata.material_types.length > 0) {
            console.log(`📝 Materials (enum): [${extractionResult.metadata.material_types.join(', ')}]`);
          }
          if (extractionResult.metadata.material_types_custom && extractionResult.metadata.material_types_custom.length > 0) {
            console.log(`📝 Materials (custom): [${extractionResult.metadata.material_types_custom.join(', ')}]`);
          }
          
          // Update topics custom
          if (extractionResult.metadata.topics_custom && extractionResult.metadata.topics_custom.length > 0) {
            for (const topic of extractionResult.metadata.topics_custom) {
              await upsertCustomMetadata('topic', topic);
            }
            console.log(`📝 Topics: [${extractionResult.metadata.topics_custom.join(', ')}]`);
          }
          
          // Update segments custom
          if (extractionResult.metadata.relevant_segments_custom && extractionResult.metadata.relevant_segments_custom.length > 0) {
            for (const segment of extractionResult.metadata.relevant_segments_custom) {
              await upsertCustomMetadata('segment', segment);
            }
            console.log(`📝 Segments: [${extractionResult.metadata.relevant_segments_custom.join(', ')}]`);
          }
          
          // Log total counts
          const counts = await getCustomTypeCounts();
          console.log(`📊 Total custom values - Materials: ${counts.materials}, Topics: ${counts.topics}, Segments: ${counts.segments}`);
          
        } catch (metadataUpdateError) {
          console.error(`❌ Error updating metadata_custom table:`, metadataUpdateError);
          // Don't fail the extraction if metadata_custom update fails
        }
        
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