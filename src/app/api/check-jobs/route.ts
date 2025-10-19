import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { PrismaClient } from '@prisma/client';
import { getLlamaClient } from '@/lib/llama';

const prisma = new PrismaClient();

// In-memory lock to prevent concurrent processing of the same document
const processingLocks = new Map<string, boolean>();

export async function POST(_request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get documents with job IDs that are still parsing
    const documents = await prisma.document.findMany({
      where: {
        userId: session.user.id,
        status: 'PARSING',
        jobId: { not: null }
      },
      select: {
        id: true,
        jobId: true,
        originalFilename: true
      }
    });

    if (documents.length === 0) {
      return NextResponse.json({ success: true, checked: 0 });
    }

    console.log(`🔍 Checking ${documents.length} LlamaParse jobs...`);

    const llamaClient = getLlamaClient();
    let updated = 0;
    let skipped = 0;

    // Check each job status
    for (const doc of documents) {
      try {
        if (!doc.jobId) continue;

        // Check if this document is already being processed
        if (processingLocks.get(doc.id)) {
          console.log(`⏭️  Skipping ${doc.id} - already being processed`);
          skipped++;
          continue;
        }

        // Get job status from LlamaParse (includes result data when complete)
        const jobStatus = await llamaClient.getJobStatus(doc.jobId);

        // If job is complete, process the result
        if (jobStatus.status === 'SUCCESS' && jobStatus.markdown) {
          console.log(`✅ Job ${doc.jobId} completed, processing result...`);

          // Set lock before processing
          processingLocks.set(doc.id, true);

          try {
            // Double-check document status hasn't changed (race condition protection)
            const currentDoc = await prisma.document.findUnique({
              where: { id: doc.id },
              select: { status: true }
            });

            if (currentDoc?.status !== 'PARSING') {
              console.log(`⏭️  Document ${doc.id} already processed (status: ${currentDoc?.status})`);
              processingLocks.delete(doc.id);
              continue;
            }

            // Update document with parsed content
            await prisma.document.update({
              where: { id: doc.id },
              data: {
                markdown: jobStatus.markdown,
                parseTokens: jobStatus.tokens,
                parseCostEstimate: jobStatus.costEstimate,
                status: 'PARSED'
              }
            });

            console.log(`📄 Document ${doc.id} updated with parsed content`);

            // Trigger metadata extraction
            try {
              const { getOpenAIClient } = await import('@/lib/openai');
              const user = await prisma.user.findUnique({
                where: { id: session.user.id }
              });

              if (user) {
                const openaiClient = getOpenAIClient();
                const extractionResult = await openaiClient.extractMetadata(jobStatus.markdown!, user.id);

                if (extractionResult.success) {
                  await prisma.document.update({
                    where: { id: doc.id },
                    data: {
                      title: extractionResult.metadata.title,
                      materialTypes: JSON.stringify(extractionResult.metadata.material_types),
                      documentType: extractionResult.metadata.document_type,
                      year: extractionResult.metadata.year,
                      relevantSegments: JSON.stringify(extractionResult.metadata.relevant_segments),
                      topics: JSON.stringify(extractionResult.metadata.topics),
                      markdownCleaned: extractionResult.cleanedMarkdown,
                      status: 'METADATA_EXTRACTED',
                      log: extractionResult.activityLog ? JSON.stringify(extractionResult.activityLog, null, 2) : null,
                    }
                  });

                  console.log(`✅ Metadata extracted for ${doc.id}`);

                  // Save to local storage
                  const { getLocalStorageClient } = await import('@/lib/localStorage');
                  const storageClient = getLocalStorageClient();
                  const filename = doc.originalFilename || `document-${Date.now()}`;

                  // Save original
                  if (jobStatus.markdown) {
                    await storageClient.saveMarkdown({
                      markdown: jobStatus.markdown,
                      filename: filename,
                      subfolder: 'original'
                    });
                  }

                  // Save cleaned
                  if (extractionResult.cleanedMarkdown) {
                    await storageClient.saveMarkdown({
                      markdown: extractionResult.cleanedMarkdown,
                      filename: filename,
                      subfolder: 'cleaned'
                    });
                  }

                  console.log(`💾 Files saved for ${doc.id}`);

                  // Update metadata_custom table with new values
                  try {
                    const { upsertCustomMetadata, getCustomTypeCounts } = await import('@/lib/dynamic-values');
                    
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
                }
              }
            } catch (metadataError) {
              console.error(`Failed to extract metadata for ${doc.id}:`, metadataError);
            }

            updated++;
          } finally {
            // Release lock after processing
            processingLocks.delete(doc.id);
          }
        } else if (jobStatus.status === 'ERROR') {
          // Job failed
          await prisma.document.update({
            where: { id: doc.id },
            data: {
              status: 'ERROR',
              errorMessage: jobStatus.error || 'LlamaParse job failed'
            }
          });
          console.error(`❌ Job ${doc.jobId} failed`);
          updated++;
        }
      } catch (error) {
        console.error(`Error checking job for document ${doc.id}:`, error);
      }
    }

    console.log(`✅ Checked ${documents.length} jobs, updated ${updated}, skipped ${skipped}`);

    return NextResponse.json({
      success: true,
      checked: documents.length,
      updated,
      skipped
    });

  } catch (error) {
    console.error('Check jobs error:', error);
    return NextResponse.json(
      { error: 'Failed to check jobs' },
      { status: 500 }
    );
  }
}
