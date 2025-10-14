import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getLocalStorageClient } from '@/lib/localStorage';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface SaveBothVersionsRequest {
  documentId: string;
}

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Parse request body
    const body = await request.json();
    const { documentId }: SaveBothVersionsRequest = body;

    if (!documentId) {
      return NextResponse.json({ error: 'documentId is required' }, { status: 400 });
    }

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

    const storageClient = getLocalStorageClient();
    const results: {
      original?: { filePath: string; fileName: string };
      cleaned?: { filePath: string; fileName: string };
    } = {};

    // Save original markdown if available
    if (document.markdown && document.markdown.trim().length > 0) {
      console.log(`💾 Saving original markdown for document ${documentId}...`);
      try {
        results.original = await storageClient.saveMarkdown({
          markdown: document.markdown,
          filename: document.filename || document.originalFilename || `document-${Date.now()}`,
          subfolder: 'original'
        });
        console.log(`✅ Original saved: ${results.original.filePath}`);
      } catch (error) {
        console.error('❌ Failed to save original markdown:', error);
      }
    }

    // Save cleaned markdown if available
    if (document.markdownCleaned && document.markdownCleaned.trim().length > 0) {
      console.log(`🧹 Saving cleaned markdown for document ${documentId}...`);
      try {
        results.cleaned = await storageClient.saveMarkdown({
          markdown: document.markdownCleaned,
          filename: document.filename || document.originalFilename || `document-${Date.now()}`,
          subfolder: 'cleaned'
        });
        console.log(`✅ Cleaned saved: ${results.cleaned.filePath}`);
      } catch (error) {
        console.error('❌ Failed to save cleaned markdown:', error);
      }
    }

    // Update document record if any saves were successful
    if (results.original || results.cleaned) {
      const updateData: {
        updatedAt: Date;
        status?: string;
        driveFileId?: string;
        driveWebViewLink?: string;
      } = {
        updatedAt: new Date()
      };

      // If we haven't saved to drive yet, mark as saved
      if (document.status !== 'SAVED_TO_DRIVE') {
        updateData.status = 'SAVED_TO_DRIVE';
      }

      // Store info about saved files
      if (results.original) {
        updateData.driveFileId = results.original.fileName;
        updateData.driveWebViewLink = `file://${results.original.filePath}`;
      }

      await prisma.document.update({
        where: { id: documentId },
        data: updateData
      });
    }

    return NextResponse.json({
      success: true,
      saved: {
        original: !!results.original,
        cleaned: !!results.cleaned
      },
      files: results
    });

  } catch (error) {
    console.error('Save both versions API error:', error);
    
    return NextResponse.json(
      { error: 'Failed to save document versions. Please try again.' },
      { status: 500 }
    );
  }
}