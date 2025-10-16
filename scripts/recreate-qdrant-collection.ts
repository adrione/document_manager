#!/usr/bin/env tsx
/**
 * Recreate Qdrant collection with updated configuration
 * 
 * This script deletes and recreates the Qdrant collection with the correct
 * vector dimensions for the mixedbread-ai/mxbai-embed-large-v1 model (1024 dimensions)
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';

// Load environment variables from .env.local
try {
  const envPath = resolve(process.cwd(), '.env.local');
  const envFile = readFileSync(envPath, 'utf8');
  
  envFile.split('\n').forEach(line => {
    const match = line.match(/^([^=:#]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      const value = match[2].trim().replace(/^["']|["']$/g, '');
      process.env[key] = value;
    }
  });
  
  console.log('✅ Loaded environment variables from .env.local\n');
} catch (error) {
  console.warn('⚠️  Could not load .env.local, using existing environment variables\n');
}

import { QdrantManager } from '../src/lib/qdrant/manager';

async function recreateCollection() {
  console.log('🔄 Recreating Qdrant collection...\n');
  
  // Debug: Show configuration
  console.log('📝 Configuration:');
  console.log(`   QDRANT_URL: ${process.env.QDRANT_URL?.substring(0, 50)}...`);
  console.log(`   QDRANT_API_KEY: ${process.env.QDRANT_API_KEY ? 'Set (' + process.env.QDRANT_API_KEY.substring(0, 20) + '...)' : 'Not set'}`);
  console.log(`   QDRANT_COLLECTION_NAME: ${process.env.QDRANT_COLLECTION_NAME || 'document_chunks (default)'}\n`);
  
  const manager = new QdrantManager();
  
  try {
    // Initialize the manager
    console.log('Initializing Qdrant manager...');
    await manager.initialize();
    console.log('✅ Manager initialized\n');
    
    // Check if collection exists
    const exists = await manager.collectionExists();
    
    if (exists) {
      console.log('⚠️  Collection already exists. It will be deleted and recreated.');
      console.log('   This will delete all existing data!\n');
    } else {
      console.log('ℹ️  Collection does not exist yet.\n');
    }
    
    // Recreate the collection (deletes if exists, then creates)
    console.log('Creating collection with new configuration...');
    console.log('  - Dense model: mixedbread-ai/mxbai-embed-large-v1');
    console.log('  - Dense dimensions: 1024');
    console.log('  - Sparse model: qdrant/bm25\n');
    
    await manager.createCollection(true); // true = recreate if exists
    
    console.log('✅ Collection recreated successfully!\n');
    
    // Get collection info
    const info = await manager.getCollectionInfo();
    console.log('📊 Collection Info:');
    console.log(`   - Name: ${info.name || 'N/A'}`);
    console.log(`   - Points count: ${info.points_count || 0}`);
    console.log(`   - Vectors count: ${info.vectors_count || 0}`);
    console.log(`   - Indexed vectors: ${info.indexed_vectors_count || 0}\n`);
    
    console.log('✅ Done! You can now upload documents.');
    
  } catch (error) {
    console.error('❌ Error recreating collection:');
    console.error(error);
    process.exit(1);
  }
}

recreateCollection();
