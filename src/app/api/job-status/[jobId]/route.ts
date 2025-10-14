import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getLlamaClient } from '@/lib/llama';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    // Check authentication
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { jobId } = await params;
    if (!jobId) {
      return NextResponse.json({ error: 'Job ID required' }, { status: 400 });
    }

    // Check if we have a document with this job ID
    const document = await prisma.document.findFirst({
      where: { 
        jobId: jobId,
        userId: session.user.id
      }
    });

    if (!document) {
      return NextResponse.json(
        { error: 'Document not found for this job' },
        { status: 404 }
      );
    }

    // Check if document is already parsed
    if (document.status === 'PARSED' && document.markdown) {
      return NextResponse.json({
        id: jobId,
        status: 'SUCCESS',
        markdown: document.markdown,
        tokens: document.parseTokens || 0,
        costEstimate: document.parseCostEstimate || 0
      });
    }

    // Check if document has error
    if (document.status === 'ERROR') {
      return NextResponse.json({
        id: jobId,
        status: 'ERROR',
        error: document.errorMessage || 'Parsing failed'
      });
    }

    // If no webhook result, check job status directly
    const llamaClient = getLlamaClient();
    const jobStatus = await llamaClient.getJobStatus(jobId);
    
    console.log(`Job ${jobId} status:`, jobStatus);

    // If job is successful, update the database
    if (jobStatus.status === 'SUCCESS' && jobStatus.markdown) {
      console.log(`Updating database for job ${jobId} with ${jobStatus.tokens || 0} tokens`);
      
      await prisma.document.update({
        where: { id: document.id },
        data: {
          markdown: jobStatus.markdown,
          parseTokens: jobStatus.tokens || 0,
          parseCostEstimate: jobStatus.costEstimate || 0,
          status: 'PARSED',
          updatedAt: new Date()
        }
      });

      console.log(`✅ Database updated for document ${document.id}`);
      console.log(`📄 Original markdown (${jobStatus.markdown.length} chars) stored in database for document ${document.id}`);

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
        } else {
          const openaiClient = getOpenAIClient();
          const extractionResult = await openaiClient.extractMetadata(jobStatus.markdown, user.id);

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
            console.log(`📊 Content sizes - Original: ${jobStatus.markdown?.length || 0} chars, Cleaned: ${extractionResult.cleanedMarkdown?.length || 0} chars`);
            
            try {
              const { getLocalStorageClient } = await import('@/lib/localStorage');
              const storageClient = getLocalStorageClient();
              
              const filename = document.filename || document.originalFilename || `document-${Date.now()}`;
              console.log(`📝 Using filename: "${filename}" for auto-save`);
              
              const saveResults = [];
              
              // Save original markdown
              if (jobStatus.markdown && jobStatus.markdown.trim().length > 0) {
                console.log(`📄 Saving original markdown (${jobStatus.markdown.length} chars) to /documents/original/`);
                try {
                  const originalResult = await storageClient.saveMarkdown({
                    markdown: jobStatus.markdown,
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
        }

      } catch (metadataError) {
        console.error(`❌ Error during automatic metadata extraction for document ${document.id}:`, metadataError);
        // Don't fail the job status if metadata extraction fails - document is still successfully parsed
      }
    }

    // If job failed, update with error
    if (jobStatus.status === 'ERROR') {
      console.log(`Job ${jobId} failed:`, jobStatus.error);
      
      await prisma.document.update({
        where: { id: document.id },
        data: {
          status: 'ERROR',
          errorMessage: jobStatus.error || 'Parsing failed',
          updatedAt: new Date()
        }
      });
    }
    
    return NextResponse.json(jobStatus);

  } catch (error) {
    console.error('Job status API error:', error);
    
    if (error instanceof Error) {
      if (error.message.includes('API key') || error.message.includes('authentication')) {
        return NextResponse.json(
          { error: 'Parser service authentication failed' },
          { status: 503 }
        );
      }
      
      if (error.message.includes('404') || error.message.includes('not found')) {
        return NextResponse.json(
          { error: 'Job not found' },
          { status: 404 }
        );
      }
    }

    return NextResponse.json(
      { error: 'Failed to get job status' },
      { status: 500 }
    );
  }
}