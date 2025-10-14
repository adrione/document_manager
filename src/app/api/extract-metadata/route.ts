import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getOpenAIClient } from '@/lib/openai';
import { ExtractMetadataRequestSchema, ExtractMetadataResponseSchema, MetadataSchema } from '@/lib/schemas';
import { validateApiResponse } from '@/lib/zodUtils';
import { normalizeArray } from '@/lib/normalization';
import { getExistingCustomValues } from '@/lib/dynamic-values';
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

    // Step 1: Extract metadata with LLM using dynamic prompts
    console.log('🤖 Extracting metadata with dynamic prompts...');
    const openaiClient = getOpenAIClient();
    const extractionResult = await openaiClient.extractMetadata(contentToAnalyze);

    if (!extractionResult.success) {
      console.error('OpenAI metadata extraction failed:', extractionResult);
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

    // Normalize material_types_custom
    if (normalizedExtraction.material_types_custom) {
      const original = normalizedExtraction.material_types_custom;
      normalizedExtraction.material_types_custom = normalizeArray(
        normalizedExtraction.material_types_custom,
        existingValues.materials,
        { threshold: 0.35, logMatches: true }
      );
      normalizationReport.materialChanged = original !== normalizedExtraction.material_types_custom;
    }

    // Normalize topics_custom
    if (normalizedExtraction.topics_custom) {
      const original = [...normalizedExtraction.topics_custom];
      normalizedExtraction.topics_custom = normalizeArray(
        normalizedExtraction.topics_custom,
        existingValues.topics,
        { threshold: 0.40, logMatches: true } // Slightly looser for topics
      );
      normalizationReport.topicsChanged = JSON.stringify(original) !== JSON.stringify(normalizedExtraction.topics_custom);
    }

    // Normalize relevant_segments_custom
    if (normalizedExtraction.relevant_segments_custom) {
      const original = [...normalizedExtraction.relevant_segments_custom];
      normalizedExtraction.relevant_segments_custom = normalizeArray(
        normalizedExtraction.relevant_segments_custom,
        existingValues.segments,
        { threshold: 0.35, logMatches: true }
      );
      normalizationReport.segmentsChanged = JSON.stringify(original) !== JSON.stringify(normalizedExtraction.relevant_segments_custom);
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
    if (normalizedExtraction.material_types_custom) {
      console.log(`   🧪 Material: "${normalizedExtraction.material_types_custom}" ${normalizationReport.materialChanged ? '(normalized)' : '(new)'}`);
    }
    if (normalizedExtraction.topics_custom && normalizedExtraction.topics_custom.length > 0) {
      console.log(`   📝 Topics: [${normalizedExtraction.topics_custom.map(t => `"${t}"`).join(', ')}] ${normalizationReport.topicsChanged ? '(normalized)' : '(new)'}`);
    }
    if (normalizedExtraction.relevant_segments_custom && normalizedExtraction.relevant_segments_custom.length > 0) {
      console.log(`   👥 Segments: [${normalizedExtraction.relevant_segments_custom.map(s => `"${s}"`).join(', ')}] ${normalizationReport.segmentsChanged ? '(normalized)' : '(new)'}`);
    }

    console.log('✨ Dynamic metadata extraction complete!');

    // Update document with extracted metadata
    await prisma.document.update({
      where: { id: documentId },
      data: {
        title: normalizedExtraction.title,
        materialTypes: JSON.stringify(normalizedExtraction.material_types),
        materialTypesCustom: normalizedExtraction.material_types_custom ? JSON.stringify(normalizedExtraction.material_types_custom) : null,
        documentType: normalizedExtraction.document_type,
        year: normalizedExtraction.year,
        relevantSegments: JSON.stringify(normalizedExtraction.relevant_segments),
        relevantSegmentsCustom: normalizedExtraction.relevant_segments_custom ? JSON.stringify(normalizedExtraction.relevant_segments_custom) : null,
        topics: JSON.stringify(normalizedExtraction.topics),
        topicsCustom: normalizedExtraction.topics_custom ? JSON.stringify(normalizedExtraction.topics_custom) : null,
        isCoreReference: normalizedExtraction.is_core_reference,
        status: 'METADATA_EXTRACTED',
        updatedAt: new Date()
      }
    });

    // Return the normalized metadata with normalization feedback
    return NextResponse.json({
      ...responseValidation.data,
      normalized: normalizationReport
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