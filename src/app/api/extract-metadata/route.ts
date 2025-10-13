import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getOpenAIClient } from '@/lib/openai';
import { ExtractMetadataRequestSchema, ExtractMetadataResponseSchema } from '@/lib/schemas';
import { validateApiResponse } from '@/lib/zodUtils';

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session) {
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

    // Validate markdown content
    if (!markdown || markdown.trim().length === 0) {
      return NextResponse.json(
        { error: 'Markdown content is required' },
        { status: 400 }
      );
    }

    // Validate markdown size (limit to 50KB for metadata extraction)
    const markdownSize = Buffer.byteLength(markdown, 'utf8');
    const maxSize = 50 * 1024; // 50KB - reasonable limit for LLM context
    
    if (markdownSize > maxSize) {
      return NextResponse.json(
        { error: 'Markdown content too large for metadata extraction (max 50KB)' },
        { status: 400 }
      );
    }

    // Initialize OpenAI client and extract metadata
    const openaiClient = getOpenAIClient();
    const result = await openaiClient.extractMetadata(markdown);

    // The OpenAI client already validates the response internally
    // but we'll validate it again for consistency
    const responseValidation = validateApiResponse(ExtractMetadataResponseSchema, result);
    if ('error' in responseValidation) {
      console.error('Invalid OpenAI metadata extraction response:', result);
      return NextResponse.json(
        { 
          error: 'Invalid response from metadata extraction service',
          success: false,
          metadata: {},
          errors: ['Service response validation failed']
        },
        { status: 500 }
      );
    }

    return NextResponse.json(responseValidation.data);

  } catch (error) {
    console.error('Extract metadata API error:', error);
    
    if (error instanceof Error) {
      // Handle specific error types
      if (error.message.includes('API key') || error.message.includes('authentication')) {
        return NextResponse.json(
          { 
            error: 'OpenAI authentication failed',
            success: false,
            metadata: {},
            errors: ['OpenAI API key invalid or missing']
          },
          { status: 503 }
        );
      }
      
      if (error.message.includes('rate limit') || error.message.includes('quota')) {
        return NextResponse.json(
          { 
            error: 'OpenAI rate limit exceeded',
            success: false,
            metadata: {},
            errors: ['Please try again later']
          },
          { status: 429 }
        );
      }

      if (error.message.includes('model') || error.message.includes('context')) {
        return NextResponse.json(
          { 
            error: 'Content too complex for analysis',
            success: false,
            metadata: {},
            errors: ['Document content exceeds analysis capabilities']
          },
          { status: 400 }
        );
      }
    }

    return NextResponse.json(
      { 
        error: 'Failed to extract metadata',
        success: false,
        metadata: {},
        errors: ['Metadata extraction service unavailable']
      },
      { status: 500 }
    );
  }
}