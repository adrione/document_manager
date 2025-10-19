import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Reset all document isQdrantSynced flags to false
 * This allows documents to be re-synced without deleting vector data
 */
export async function POST() {
  try {
    // Check authentication
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    console.log('[Reset Flags] Resetting all document sync flags...');

    // Update all documents to set isQdrantSynced to false
    const result = await prisma.document.updateMany({
      where: {
        userId: session.user.id,
        isQdrantSynced: true
      },
      data: {
        isQdrantSynced: false,
        qdrantSyncedErrorMessage: null // Clear any previous errors
      }
    });

    console.log(`[Reset Flags] Reset ${result.count} document(s)`);

    return NextResponse.json({
      success: true,
      count: result.count,
      message: `Successfully reset ${result.count} document sync flag(s)`
    });

  } catch (error) {
    console.error('[Reset Flags] Error:', error);
    return NextResponse.json(
      { 
        error: 'Failed to reset sync flags',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
