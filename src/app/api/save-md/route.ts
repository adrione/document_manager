import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getGoogleDriveClient } from '@/lib/googleDrive';
import { SaveMdRequestSchema, SaveMdResponseSchema } from '@/lib/schemas';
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
    const validation = validateApiResponse(SaveMdRequestSchema, body);
    
    if ('error' in validation) {
      return NextResponse.json(
        { error: 'Invalid request data', details: validation.error },
        { status: 400 }
      );
    }

    const { markdown, filename } = validation.data;

    // Validate markdown content
    if (!markdown || markdown.trim().length === 0) {
      return NextResponse.json(
        { error: 'Markdown content is required' },
        { status: 400 }
      );
    }

    // Validate markdown size (limit to 10MB)
    const markdownSize = Buffer.byteLength(markdown, 'utf8');
    const maxSize = 10 * 1024 * 1024; // 10MB
    
    if (markdownSize > maxSize) {
      return NextResponse.json(
        { error: 'Markdown content exceeds 10MB limit' },
        { status: 400 }
      );
    }

    // Initialize Google Drive client and save markdown
    const driveClient = getGoogleDriveClient();
    const result = await driveClient.saveMarkdown({
      markdown,
      filename: filename || `document-${Date.now()}`
    });

    // Validate response
    const responseValidation = validateApiResponse(SaveMdResponseSchema, result);
    if ('error' in responseValidation) {
      console.error('Invalid Google Drive response:', result);
      return NextResponse.json(
        { error: 'Invalid response from storage service' },
        { status: 500 }
      );
    }

    return NextResponse.json(responseValidation.data);

  } catch (error) {
    console.error('Save MD API error:', error);
    
    if (error instanceof Error) {
      // Handle specific error types
      if (error.message.includes('credentials') || error.message.includes('authentication')) {
        return NextResponse.json(
          { error: 'Google Drive authentication failed. Please check service account configuration.' },
          { status: 503 }
        );
      }
      
      if (error.message.includes('quota') || error.message.includes('limit')) {
        return NextResponse.json(
          { error: 'Google Drive storage quota exceeded. Please check your account.' },
          { status: 429 }
        );
      }
      
      if (error.message.includes('permission')) {
        return NextResponse.json(
          { error: 'Insufficient permissions to save to Google Drive.' },
          { status: 403 }
        );
      }
    }

    return NextResponse.json(
      { error: 'Failed to save to Google Drive. Please try again.' },
      { status: 500 }
    );
  }
}