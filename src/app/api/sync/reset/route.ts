import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export async function POST(_request: NextRequest) {
  try {
    // Check authentication
    const session = await auth();
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Reset isQdrantSynced to false for all documents belonging to the user
    const result = await prisma.document.updateMany({
      where: {
        userId: session.user.id
      },
      data: {
        isQdrantSynced: false,
        updatedAt: new Date()
      }
    });

    console.log(`🔄 Reset sync status for ${result.count} documents for user ${session.user.id}`);

    return NextResponse.json({
      success: true,
      count: result.count,
      message: `Reset sync status for ${result.count} documents`
    });

  } catch (error) {
    console.error('Reset sync API error:', error);
    
    return NextResponse.json(
      { error: 'Failed to reset sync status' },
      { status: 500 }
    );
  }
}