import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getLocalStorageClient } from '@/lib/localStorage';
import { SaveMdRequestSchema, SaveMdResponseSchema } from '@/lib/schemas';
import { validateApiResponse } from '@/lib/zodUtils';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session || !session.user) {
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

    const { documentId, markdown, filename } = validation.data;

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
    const contentToSave = markdown || document.markdown;
    const filenameToUse = filename || document.filename;

    // Validate markdown content
    if (!contentToSave || contentToSave.trim().length === 0) {
      return NextResponse.json(
        { error: 'No markdown content available to save' },
        { status: 400 }
      );
    }

    // Validate markdown size (limit to 10MB)
    if (!markdown) {
      return NextResponse.json({ error: 'Markdown content is required' }, { status: 400 });
    }
    const markdownSize = Buffer.byteLength(markdown, 'utf8');
    const maxSize = 10 * 1024 * 1024; // 10MB
    
    if (markdownSize > maxSize) {
      return NextResponse.json(
        { error: 'Markdown content exceeds 10MB limit' },
        { status: 400 }
      );
    }

    // Initialize local storage client and save markdown
    const storageClient = getLocalStorageClient();
    const result = await storageClient.saveMarkdown({
      markdown: contentToSave,
      filename: filenameToUse || `document-${Date.now()}`
      // No subfolder specified for backward compatibility - saves to root /documents
    });

    // Update document record with save information
    await prisma.document.update({
      where: { id: documentId },
      data: {
        driveFileId: result.fileName,
        driveWebViewLink: `file://${result.filePath}`,
        status: document.status === 'PARSED' ? 'SAVED_TO_DRIVE' : document.status,
        updatedAt: new Date()
      }
    });

    // Transform local storage response to match expected schema
    const responseData = {
      driveFileId: result.fileName, // Use filename as ID for local storage
      driveWebViewLink: `file://${result.filePath}` // Local file path
    };

    // Validate response
    const responseValidation = validateApiResponse(SaveMdResponseSchema, responseData);
    if ('error' in responseValidation) {
      console.error('Invalid local storage response:', responseData);
      return NextResponse.json(
        { error: 'Invalid response from storage service' },
        { status: 500 }
      );
    }

    return NextResponse.json(responseValidation.data);

  } catch (error) {
    console.error('Save MD API error:', error);
    
    if (error instanceof Error) {
      // Handle specific error types for local storage
      if (error.message.includes('EACCES') || error.message.includes('permission')) {
        return NextResponse.json(
          { error: 'Insufficient permissions to write to local storage.' },
          { status: 403 }
        );
      }
      
      if (error.message.includes('ENOSPC') || error.message.includes('space')) {
        return NextResponse.json(
          { error: 'Insufficient disk space for local storage.' },
          { status: 507 }
        );
      }
      
      if (error.message.includes('ENOENT')) {
        return NextResponse.json(
          { error: 'Local storage directory not accessible.' },
          { status: 500 }
        );
      }
    }

    return NextResponse.json(
      { error: 'Failed to save to local storage. Please try again.' },
      { status: 500 }
    );
  }
}