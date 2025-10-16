import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getOpenAIClient } from '@/lib/openai';
import { ExtractMetadataRequestSchema, ExtractMetadataResponseSchema, MetadataSchema } from '@/lib/schemas';
import { validateApiResponse } from '@/lib/zodUtils';
import { normalizeArray } from '@/lib/normalization';
import { getExistingCustomValues } from '@/lib/dynamic-values';
import { parseActivityLog, serializeActivityLog } from '@/lib/activity-logger';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Parse and validate request body
    const body = await request.json();
    const validation = validateApiResponse(ExtractMetadataRequestSchema, body);
    
    if ('error' in validation) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error },
        { status: 400 }
      );
    }

    const { documentId, markdown } = validation.data;

    // Get the document from database
    const document = await prisma.document.findFirst({
      where: {
        id: documentId,
        userId: session.user.id
      }
    });

    if (!document) {
      return NextResponse.json(
        { error: 'Document not found' },
        { status: 404 }
      );
    }

    // Use document's markdown if not provided in request
    const contentToAnalyze = markdown || document.markdown;

    if (!contentToAnalyze || contentToAnalyze.trim().length === 0) {
      return NextResponse.json(
        { error: 'No markdown content available for analysis' },
        { status: 400 }
      );
    }

    // Get existing activity log from document
    const currentLog = parseActivityLog(document.log);

    // Step 1: Extract metadata with LLM using dynamic prompts
    console.log('🤖 Extracting metadata with dynamic prompts...');
    const openaiClient = getOpenAIClient();
    const extractionResult = await openaiClient.extractMetadata(contentToAnalyze, session.user.id, currentLog);

    if (!extractionResult.success) {
      console.error('OpenAI metadata extraction failed:', extractionResult);
      
      // Save failed activity log
      if (extractionResult.activityLog) {
        await prisma.document.update({
          where: { id: documentId },
          data: {
            log: serializeActivityLog(extractionResult.activityLog),
            updatedAt: new Date()
          }
        });
      }
      
      return NextResponse.json(
        { 
          success: false,
          errors: extractionResult.errors || ['Failed to extract metadata']
        },
        { status: 500 }
      );
    }

    // Step 2: Validate against dynamic schema
    console.log('✅ Validating dynamic schema...');
    const schemaValidation = validateApiResponse(MetadataSchema, extractionResult.metadata);
    
    if ('error' in schemaValidation) {
      console.error('Schema validation failed:', schemaValidation.error);
      return NextResponse.json(
        { 
          success: false,
          errors: [schemaValidation.error]
        },
        { status: 400 }
      );
    }

    const validatedExtraction = schemaValidation.data;

    // Step 3: Get existing values for normalization
    console.log('📚 Loading existing values for normalization...');
    const existingValues = await getExistingCustomValues({ topN: 1000 });

    // Step 4: Normalize custom values (prevent duplicates)
    console.log('🔄 Normalizing custom values...');
    
    const normalizedExtraction = { ...validatedExtraction };
    const normalizationReport = {
      materialChanged: false,
      topicsChanged: false,
      segmentsChanged: false
    };

    // Normalize material_types
    if (normalizedExtraction.material_types) {
      const original = [...normalizedExtraction.material_types];
      normalizedExtraction.material_types = normalizeArray(
        normalizedExtraction.material_types,
        existingValues.materials,
        { threshold: 0.35, logMatches: true }
      );
      normalizationReport.materialChanged = JSON.stringify(original) !== JSON.stringify(normalizedExtraction.material_types);
    }

    // Normalize topics
    if (normalizedExtraction.topics) {
      const original = [...normalizedExtraction.topics];
      normalizedExtraction.topics = normalizeArray(
        normalizedExtraction.topics,
        existingValues.topics,
        { threshold: 0.40, logMatches: true } // Slightly looser for topics
      );
      normalizationReport.topicsChanged = JSON.stringify(original) !== JSON.stringify(normalizedExtraction.topics);
    }

    // Normalize relevant_segments
    if (normalizedExtraction.relevant_segments) {
      const original = [...normalizedExtraction.relevant_segments];
      normalizedExtraction.relevant_segments = normalizeArray(
        normalizedExtraction.relevant_segments,
        existingValues.segments,
        { threshold: 0.35, logMatches: true }
      );
      normalizationReport.segmentsChanged = JSON.stringify(original) !== JSON.stringify(normalizedExtraction.relevant_segments);
    }

    // Step 5: Prepare response
    const responseValidation = validateApiResponse(ExtractMetadataResponseSchema, {
      success: true,
      metadata: normalizedExtraction
    });
    
    if ('error' in responseValidation) {
      console.error('Response validation failed:', responseValidation.error);
      return NextResponse.json(
        { 
          success: false,
          errors: ['Invalid response format']
        },
        { status: 500 }
      );
    }

    // Step 6: Log custom values added
    console.log('📊 Custom values detected:');
    if (normalizedExtraction.material_types && normalizedExtraction.material_types.length > 0) {
      console.log(`   🧪 Materials: [${normalizedExtraction.material_types.map(m => `"${m}"`).join(', ')}] ${normalizationReport.materialChanged ? '(normalized)' : '(new)'}`);
    }
    if (normalizedExtraction.topics && normalizedExtraction.topics.length > 0) {
      console.log(`   📝 Topics: [${normalizedExtraction.topics.map(t => `"${t}"`).join(', ')}] ${normalizationReport.topicsChanged ? '(normalized)' : '(new)'}`);
    }
    if (normalizedExtraction.relevant_segments && normalizedExtraction.relevant_segments.length > 0) {
      console.log(`   👥 Segments: [${normalizedExtraction.relevant_segments.map(s => `"${s}"`).join(', ')}] ${normalizationReport.segmentsChanged ? '(normalized)' : '(new)'}`);
    }

    console.log('✨ Dynamic metadata extraction complete!');

    // Update document with extracted metadata and activity log
    await prisma.document.update({
      where: { id: documentId },
      data: {
        title: normalizedExtraction.title,
        materialTypes: JSON.stringify(normalizedExtraction.material_types),
        documentType: normalizedExtraction.document_type,
        year: normalizedExtraction.year,
        relevantSegments: JSON.stringify(normalizedExtraction.relevant_segments),
        topics: JSON.stringify(normalizedExtraction.topics),
        isCoreReference: normalizedExtraction.is_core_reference,
        markdownCleaned: extractionResult.cleanedMarkdown, // Save cleaned markdown
        status: 'METADATA_EXTRACTED',
        log: extractionResult.activityLog ? serializeActivityLog(extractionResult.activityLog) : document.log,
        updatedAt: new Date()
      }
    });

    // Return the normalized metadata with normalization feedback and usage stats
    return NextResponse.json({
      ...responseValidation.data,
      normalized: normalizationReport,
      usage: extractionResult.usage
    });

  } catch (error) {
    console.error('❌ Extract metadata API error:', error);
    
    if (error instanceof Error) {
      // Handle specific error types
      if (error.message.includes('API key') || error.message.includes('authentication')) {
        return NextResponse.json(
          { 
            success: false,
            errors: ['OpenAI service authentication failed']
          },
          { status: 503 }
        );
      }
      
      if (error.message.includes('rate limit') || error.message.includes('quota')) {
        return NextResponse.json(
          { 
            success: false,
            errors: ['OpenAI service rate limit exceeded. Please try again later.']
          },
          { status: 429 }
        );
      }
    }

    return NextResponse.json(
      { 
        success: false,
        errors: [error instanceof Error ? error.message : 'Failed to extract metadata. Please try again.']
      },
      { status: 500 }
    );
  }
}