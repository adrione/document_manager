#!/usr/bin/env tsx

/**
 * Verify the metadata_custom table and its data
 * Run with: npx tsx scripts/verify-table.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function verifyTable() {
  console.log('🔍 Verifying metadata_custom table...\n');

  try {
    // Check if table exists and get all data
    const allRecords = await prisma.metadataCustom.findMany({
      orderBy: [
        { customType: 'asc' },
        { count: 'desc' }
      ]
    });

    console.log(`📊 Found ${allRecords.length} records in metadata_custom table:\n`);

    // Group by type
    const byType = {
      material: allRecords.filter(r => r.customType === 'material'),
      topic: allRecords.filter(r => r.customType === 'topic'),
      segment: allRecords.filter(r => r.customType === 'segment')
    };

    console.log(`📝 Materials (${byType.material.length} entries):`);
    byType.material.forEach(r => console.log(`  - "${r.value}" (used ${r.count}x)`));
    if (byType.material.length === 0) console.log('  (none yet)');

    console.log(`\n🏷️ Topics (${byType.topic.length} entries):`);
    byType.topic.forEach(r => console.log(`  - "${r.value}" (used ${r.count}x)`));
    if (byType.topic.length === 0) console.log('  (none yet)');

    console.log(`\n👥 Segments (${byType.segment.length} entries):`);
    byType.segment.forEach(r => console.log(`  - "${r.value}" (used ${r.count}x)`));
    if (byType.segment.length === 0) console.log('  (none yet)');

    console.log('\n✅ Table verification complete!');
    console.log(`📍 Database location: ${process.cwd()}/prisma/dev.db`);
    console.log('📝 Table name: metadata_custom');
    console.log('🗄️ Table mapping: MetadataCustom model -> metadata_custom table');

  } catch (error) {
    console.error('❌ Verification failed:', error);
  } finally {
    await prisma.$disconnect();
  }
}

verifyTable();