import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { PrismaClient } from '@prisma/client';
import { getLlamaClient } from '@/lib/llama';

const prisma = new PrismaClient();

export async function POST(request: NextRequest) {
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

    // Check each job status
    for (const doc of documents) {
      try {
        if (!doc.jobId) continue;

        // Get job status from LlamaParse (includes result data when complete)
        const jobStatus = await llamaClient.getJobStatus(doc.jobId);

        // If job is complete, process the result
        if (jobStatus.status === 'SUCCESS' && jobStatus.markdown) {
          console.log(`✅ Job ${doc.jobId} completed, processing result...`);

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
                      isCoreReference: extractionResult.metadata.is_core_reference,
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
                }
              }
          } catch (metadataError) {
            console.error(`Failed to extract metadata for ${doc.id}:`, metadataError);
          }

          updated++;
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

    console.log(`✅ Checked ${documents.length} jobs, updated ${updated}`);

    return NextResponse.json({
      success: true,
      checked: documents.length,
      updated
    });

  } catch (error) {
    console.error('Check jobs error:', error);
    return NextResponse.json(
      { error: 'Failed to check jobs' },
      { status: 500 }
    );
  }
}
