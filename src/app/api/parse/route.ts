import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getLlamaClient } from '@/lib/llama';
import { ParseRequestSchema, ParseResponseSchema } from '@/lib/schemas';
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
    const validation = validateApiResponse(ParseRequestSchema, body);
    
    if ('error' in validation) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error },
        { status: 400 }
      );
    }

    const { file, filename, context7 } = validation.data;

    // Validate file size (base64 encoded, so approximately 4/3 of original size)
    const estimatedSize = (file.length * 3) / 4;
    const maxSize = 50 * 1024 * 1024; // 50MB
    
    if (estimatedSize > maxSize) {
      return NextResponse.json(
        { error: 'File size exceeds 50MB limit' },
        { status: 400 }
      );
    }

    // Initialize Llama client and parse document
    const llamaClient = getLlamaClient();
    const result = await llamaClient.parseDocument({
      file,
      filename,
      context7
    });

    // Validate response
    const responseValidation = validateApiResponse(ParseResponseSchema, result);
    if ('error' in responseValidation) {
      console.error('Invalid LlamaParse response:', result);
      return NextResponse.json(
        { error: 'Invalid response from parser service' },
        { status: 500 }
      );
    }

    return NextResponse.json(responseValidation.data);

  } catch (error) {
    console.error('Parse API error:', error);
    
    if (error instanceof Error) {
      // Handle specific error types
      if (error.message.includes('API key') || error.message.includes('authentication')) {
        return NextResponse.json(
          { error: 'Parser service authentication failed' },
          { status: 503 }
        );
      }
      
      if (error.message.includes('rate limit') || error.message.includes('quota')) {
        return NextResponse.json(
          { error: 'Parser service rate limit exceeded. Please try again later.' },
          { status: 429 }
        );
      }
    }

    return NextResponse.json(
      { error: 'Failed to parse document. Please try again.' },
      { status: 500 }
    );
  }
}