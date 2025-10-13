import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getOpenAIClient } from '@/lib/openai';
import { ExtractMetadataRequestSchema, ExtractMetadataResponseSchema, MetadataSchema } from '@/lib/schemas';
import { validateApiResponse } from '@/lib/zodUtils';
import { normalizeValue, normalizeArray } from '@/lib/normalization';
import { getExistingCustomValues } from '@/lib/dynamic-values';
import { PrismaClient } from '@prisma/client';

// Use the global prisma instance or create one
declare global {
  var __prisma: PrismaClient | undefined;
}

if (!globalThis.__prisma) {
  globalThis.__prisma = new PrismaClient();
}

const prisma = globalThis.__prisma;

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

    const { markdown } = validation.data;

    if (!markdown || markdown.trim().length === 0) {
      return NextResponse.json(
        { error: 'Markdown content is required' },
        { status: 400 }
      );
    }

    // Step 1: Extract metadata with LLM using dynamic prompts
    console.log('🤖 Extracting metadata with dynamic prompts...');
    const openaiClient = getOpenAIClient();
    const extractionResult = await openaiClient.extractMetadata(markdown);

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
    
    let normalizedExtraction = { ...validatedExtraction };
    let normalizationReport = {
      materialChanged: false,
      topicsChanged: false,
      segmentsChanged: false
    };

    // Normalize material_type_custom
    if (normalizedExtraction.material_type_custom) {
      const original = normalizedExtraction.material_type_custom;
      normalizedExtraction.material_type_custom = normalizeValue(
        normalizedExtraction.material_type_custom,
        existingValues.materials,
        { threshold: 0.35, logMatches: true }
      );
      normalizationReport.materialChanged = original !== normalizedExtraction.material_type_custom;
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
    if (normalizedExtraction.material_type_custom) {
      console.log(`   🧪 Material: "${normalizedExtraction.material_type_custom}" ${normalizationReport.materialChanged ? '(normalized)' : '(new)'}`);
    }
    if (normalizedExtraction.topics_custom && normalizedExtraction.topics_custom.length > 0) {
      console.log(`   📝 Topics: [${normalizedExtraction.topics_custom.map(t => `"${t}"`).join(', ')}] ${normalizationReport.topicsChanged ? '(normalized)' : '(new)'}`);
    }
    if (normalizedExtraction.relevant_segments_custom && normalizedExtraction.relevant_segments_custom.length > 0) {
      console.log(`   👥 Segments: [${normalizedExtraction.relevant_segments_custom.map(s => `"${s}"`).join(', ')}] ${normalizationReport.segmentsChanged ? '(normalized)' : '(new)'}`);
    }

    console.log('✨ Dynamic metadata extraction complete!');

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