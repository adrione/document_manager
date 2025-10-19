import { NextResponse } from 'next/server';
import { getQdrantManager } from '@/lib/qdrant/manager';
import { auth } from '@/lib/auth';

/**
 * POST /api/qdrant/recreate
 * 
 * Recreates the Qdrant collection with updated configuration.
 * WARNING: This deletes all existing data!
 */
export async function POST(_request: Request) {
  try {
    // Check authentication
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    console.log('[Qdrant Recreate] Starting collection recreation...');
    
    const manager = getQdrantManager();
    
    // Initialize
    await manager.initialize();
    console.log('[Qdrant Recreate] Manager initialized');
    
    // Check if collection exists
    const exists = await manager.collectionExists();
    console.log(`[Qdrant Recreate] Collection exists: ${exists}`);
    
    // Recreate collection
    console.log('[Qdrant Recreate] Recreating collection with new configuration...');
    console.log('  - Dense model: mixedbread-ai/mxbai-embed-large-v1');
    console.log('  - Dense dimensions: 1024');
    console.log('  - Sparse model: qdrant/bm25');
    
    await manager.createCollection(true); // true = recreate if exists
    
    // Get collection info
    const info = await manager.getCollectionInfo();
    
    console.log('[Qdrant Recreate] Collection recreated successfully');
    
    return NextResponse.json({
      success: true,
      message: 'Collection recreated successfully',
      collection: {
        name: info.name,
        pointsCount: info.points_count || 0,
        vectorsCount: info.vectors_count || 0,
        indexedVectorsCount: info.indexed_vectors_count || 0,
      },
      warning: 'All previous data has been deleted',
    });
    
  } catch (error) {
    console.error('[Qdrant Recreate] Error:', error);
    
    return NextResponse.json(
      {
        error: 'Failed to recreate collection',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
