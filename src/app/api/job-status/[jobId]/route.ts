import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getLlamaClient } from '@/lib/llama';
import { parseActivityLog, serializeActivityLog, addActivityStep, createActivityLog } from '@/lib/activity-logger';
import { PrismaClient } from '@prisma/client';
import path from 'path';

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
                documentType: extractionResult.metadata.document_type,
                year: extractionResult.metadata.year,
                relevantSegments: JSON.stringify(extractionResult.metadata.relevant_segments),
                topics: JSON.stringify(extractionResult.metadata.topics),
                isCoreReference: extractionResult.metadata.is_core_reference,
                markdownCleaned: extractionResult.cleanedMarkdown, // Store cleaned markdown
                status: 'METADATA_EXTRACTED',
                log: extractionResult.activityLog ? JSON.stringify(extractionResult.activityLog, null, 2) : null,
                updatedAt: new Date()
              }
            });

            console.log(`✅ Metadata automatically extracted for document ${document.id}: "${extractionResult.metadata.title}"`);
            
            // Log token usage if available
            if (extractionResult.usage) {
              const { formatTokenUsageForLog } = await import('@/lib/token-utils');
              console.log(`📊 ${formatTokenUsageForLog(extractionResult.usage)}`);
            }
            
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
              
              // Update materials
              if (extractionResult.metadata.material_types && extractionResult.metadata.material_types.length > 0) {
                for (const material of extractionResult.metadata.material_types) {
                  await upsertCustomMetadata('material', material);
                }
                console.log(`📝 Materials: [${extractionResult.metadata.material_types.join(', ')}]`);
              }
              
              // Update topics
              if (extractionResult.metadata.topics && extractionResult.metadata.topics.length > 0) {
                for (const topic of extractionResult.metadata.topics) {
                  await upsertCustomMetadata('topic', topic);
                }
                console.log(`📝 Topics: [${extractionResult.metadata.topics.join(', ')}]`);
              }
              
              // Update segments
              if (extractionResult.metadata.relevant_segments && extractionResult.metadata.relevant_segments.length > 0) {
                for (const segment of extractionResult.metadata.relevant_segments) {
                  await upsertCustomMetadata('segment', segment);
                }
                console.log(`📝 Segments: [${extractionResult.metadata.relevant_segments.join(', ')}]`);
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

    // If job failed, try Nougat OCR fallback
    if (jobStatus.status === 'ERROR') {
      // Extract error message properly from LlamaParse response
      const errorMessage = jobStatus.error_message || jobStatus.error || 'Parsing failed';
      console.log(`Job ${jobId} failed:`, errorMessage);
      console.log(`Full error object:`, jobStatus);
      
      // Create/update activity log with parsing failure
      let currentLog = parseActivityLog(document.log);
      currentLog = addActivityStep(currentLog, {
        step: 'llamaparse',
        status: 'failed',
        error: errorMessage,
        metadata: {
          error_code: jobStatus.error_code,
          full_error: jobStatus
        }
      });
      
      // Try Marker-PDF fallback if we have the original file
      console.log(`📄 Attempting Marker-PDF fallback for document ${document.id}...`);
      
      try {
        // Import Marker-PDF client
        const { getMarkerClient } = await import('@/lib/marker');
        
        // Construct the original file path using the saved filename
        const originalFilePath = path.join(process.cwd(), 'uploads', document.filename);
        console.log(`📄 Looking for original file at: ${originalFilePath}`);
        console.log(`📋 Document details - ID: ${document.id}, filename: ${document.filename}, originalFilename: ${document.originalFilename}`);
        
        // Check if original file exists
        const fs = await import('fs/promises');
        let finalFilePath = originalFilePath;
        
        try {
          await fs.access(originalFilePath);
          console.log(`✅ Found original file at: ${originalFilePath}`);
        } catch {
          // Try fallback with just the original filename (for older documents)
          const fallbackPath = path.join(process.cwd(), 'uploads', document.originalFilename);
          console.log(`❌ Original file not found at ${originalFilePath}, trying fallback: ${fallbackPath}`);
          
          try {
            await fs.access(fallbackPath);
            finalFilePath = fallbackPath;
            console.log(`✅ Found file at fallback path: ${fallbackPath}`);
          } catch {
            console.log(`❌ File not found at fallback path either: ${fallbackPath}`);
            throw new Error(`Original file not found for Marker-PDF processing. Tried: ${originalFilePath} and ${fallbackPath}`);
          }
        }
        
        // Process with Marker-PDF
        const markerClient = getMarkerClient();
        const markerResult = await markerClient.processDocument(finalFilePath, {}, currentLog);
        
        if (markerResult.success && markerResult.markdown) {
          console.log(`✅ Marker-PDF fallback succeeded! Generated ${markerResult.markdown.length} characters`);
          
          // Estimate token count for Marker-PDF result
          const tokens = Math.ceil(markerResult.markdown.length / 4);
          const costEstimate = 0; // Marker-PDF is free
          
          // Update document with Marker-PDF results
          await prisma.document.update({
            where: { id: document.id },
            data: {
              markdown: markerResult.markdown,
              parseTokens: tokens,
              parseCostEstimate: costEstimate,
              status: 'PARSED',
              log: markerResult.activityLog ? serializeActivityLog(markerResult.activityLog) : serializeActivityLog(currentLog),
              updatedAt: new Date()
            }
          });
          
          console.log(`✅ Document ${document.id} successfully processed with Marker-PDF fallback`);
          
          // Continue with automatic metadata extraction
          console.log(`🤖 Starting automatic metadata extraction after Marker-PDF processing...`);
          
          try {
            // Import the OpenAI client
            const { getOpenAIClient } = await import('@/lib/openai');
            
            // Get the user for the metadata extraction
            const user = await prisma.user.findUnique({
              where: { id: document.userId }
            });

            if (user) {
              const openaiClient = getOpenAIClient();
              const extractionResult = await openaiClient.extractMetadata(markerResult.markdown, user.id);

              if (extractionResult.success) {
                // Update document with extracted metadata and cleaned markdown
                await prisma.document.update({
                  where: { id: document.id },
                  data: {
                    title: extractionResult.metadata.title,
                    materialTypes: JSON.stringify(extractionResult.metadata.material_types),
                    documentType: extractionResult.metadata.document_type,
                    year: extractionResult.metadata.year,
                    relevantSegments: JSON.stringify(extractionResult.metadata.relevant_segments),
                    topics: JSON.stringify(extractionResult.metadata.topics),
                    isCoreReference: extractionResult.metadata.is_core_reference,
                    markdownCleaned: extractionResult.cleanedMarkdown,
                    status: 'METADATA_EXTRACTED',
                    log: extractionResult.activityLog ? JSON.stringify(extractionResult.activityLog, null, 2) : null,
                    updatedAt: new Date()
                  }
                });

                console.log(`✅ Metadata extracted after Marker-PDF fallback: "${extractionResult.metadata.title}"`);
                
                // Auto-save both versions
                try {
                  const { getLocalStorageClient } = await import('@/lib/localStorage');
                  const storageClient = getLocalStorageClient();
                  
                  const filename = document.filename || document.originalFilename || `document-${Date.now()}`;
                  
                  // Save original (Marker-PDF) markdown
                  if (markerResult.markdown && markerResult.markdown.trim().length > 0) {
                    const originalResult = await storageClient.saveMarkdown({
                      markdown: markerResult.markdown,
                      filename: filename,
                      subfolder: 'original'
                    });
                    console.log(`✅ Marker-PDF markdown saved: ${originalResult.filePath}`);
                  }
                  
                  // Save cleaned markdown
                  if (extractionResult.cleanedMarkdown && extractionResult.cleanedMarkdown.trim().length > 0) {
                    const cleanedResult = await storageClient.saveMarkdown({
                      markdown: extractionResult.cleanedMarkdown,
                      filename: filename,
                      subfolder: 'cleaned'
                    });
                    console.log(`✅ Cleaned markdown saved: ${cleanedResult.filePath}`);
                  }
                  
                } catch (autoSaveError) {
                  console.error(`❌ Auto-save failed after Marker-PDF processing:`, autoSaveError);
                }

                // Update metadata_custom table
                try {
                  const { upsertCustomMetadata, getCustomTypeCounts } = await import('@/lib/dynamic-values');
                  
                  if (extractionResult.metadata.material_types?.length) {
                    for (const material of extractionResult.metadata.material_types) {
                      await upsertCustomMetadata('material', material);
                    }
                  }
                  
                  if (extractionResult.metadata.topics?.length) {
                    for (const topic of extractionResult.metadata.topics) {
                      await upsertCustomMetadata('topic', topic);
                    }
                  }
                  
                  if (extractionResult.metadata.relevant_segments?.length) {
                    for (const segment of extractionResult.metadata.relevant_segments) {
                      await upsertCustomMetadata('segment', segment);
                    }
                  }
                  
                } catch (metadataUpdateError) {
                  console.error(`❌ Error updating metadata_custom:`, metadataUpdateError);
                }
              }
            }
          } catch (metadataError) {
            console.error(`❌ Error during metadata extraction after Marker-PDF:`, metadataError);
            // Document is still successfully parsed with Marker-PDF
          }
          
          // Return success status for Marker-PDF processing
          return NextResponse.json({
            id: jobId,
            status: 'SUCCESS',
            markdown: markerResult.markdown,
            tokens: tokens,
            costEstimate: costEstimate,
            processing_method: 'marker_pdf_fallback'
          });
          
        } else {
          // Marker-PDF also failed
          console.error(`❌ Marker-PDF fallback also failed:`, markerResult.error);
          currentLog = addActivityStep(currentLog, {
            step: 'marker_pdf',
            status: 'failed',
            error: markerResult.error || 'Marker-PDF processing failed',
            metadata: { reason: 'marker_processing_failed' }
          });
        }
        
      } catch (markerError) {
        console.error(`❌ Marker-PDF fallback error:`, markerError);
        currentLog = addActivityStep(currentLog, {
          step: 'marker_pdf',
          status: 'failed',
          error: markerError instanceof Error ? markerError.message : 'Unknown Marker-PDF error',
          metadata: { full_error: markerError }
        });
      }
      
      // Determine if Marker-PDF failure was due to not being installed
      const markerNotInstalled = currentLog.steps.some(step => 
        step.step === 'marker_pdf' && 
        step.metadata?.reason === 'marker_not_installed'
      );
      
      let finalErrorMessage = `Document processing failed: ${errorMessage}`;
      if (markerNotInstalled) {
        finalErrorMessage += '. Marker-PDF fallback is not available (optional feature not installed).';
      } else {
        finalErrorMessage += '. Marker-PDF fallback also failed.';
      }

      // If both LlamaParse and Marker-PDF failed, update document with error status
      await prisma.document.update({
        where: { id: document.id },
        data: {
          status: 'ERROR',
          errorMessage: finalErrorMessage,
          log: serializeActivityLog(currentLog),
          updatedAt: new Date()
        }
      });

      // Return error status immediately
      return NextResponse.json({
        id: jobId,
        status: 'ERROR',
        error: finalErrorMessage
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