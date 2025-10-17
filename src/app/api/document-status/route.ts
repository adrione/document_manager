import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get document IDs from request
    const { documentIds } = await request.json();

    if (!documentIds || !Array.isArray(documentIds)) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    // Fetch status for all documents
    const documents = await prisma.document.findMany({
      where: {
        id: { in: documentIds },
        userId: session.user.id
      },
      select: {
        id: true,
        status: true,
        errorMessage: true,
        originalFilename: true
      }
    });

    return NextResponse.json({
      success: true,
      documents
    });

  } catch (error) {
    console.error('Document status check error:', error);
    return NextResponse.json(
      { error: 'Failed to check document status' },
      { status: 500 }
    );
  }
}
