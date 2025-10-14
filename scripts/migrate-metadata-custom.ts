#!/usr/bin/env tsx

/**
 * Migration script to populate metadata_custom table from existing Document records
 * Run with: npx tsx scripts/migrate-metadata-custom.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function migrateMetadataCustom() {
  console.log('🚀 Starting metadata_custom table migration...\n');

  try {
    // Get all documents with metadata
    const documents = await prisma.document.findMany({
      select: {
        id: true,
        materialTypesCustom: true,
        topicsCustom: true,
        relevantSegmentsCustom: true,
        title: true
      }
    });

    console.log(`📄 Found ${documents.length} documents to process\n`);

    let materialsAdded = 0;
    let topicsAdded = 0;
    let segmentsAdded = 0;

    // Track all unique values
    const materialCounts = new Map<string, number>();
    const topicCounts = new Map<string, number>();
    const segmentCounts = new Map<string, number>();

    // Parse JSON arrays helper
    function parseJsonArray(jsonString: string | null): string[] {
      if (!jsonString) return [];
      try {
        const parsed = JSON.parse(jsonString);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    // Process each document
    for (const doc of documents) {
      console.log(`📋 Processing document: ${doc.title || doc.id}`);

      // Process material type custom
      if (doc.materialTypesCustom) {
        materialCounts.set(doc.materialTypesCustom, (materialCounts.get(doc.materialTypesCustom) || 0) + 1);
        console.log(`  📝 Material: "${doc.materialTypesCustom}"`);
      }

      // Process topics custom
      const topics = parseJsonArray(doc.topicsCustom);
      for (const topic of topics) {
        topicCounts.set(topic, (topicCounts.get(topic) || 0) + 1);
        console.log(`  🏷️ Topic: "${topic}"`);
      }

      // Process segments custom
      const segments = parseJsonArray(doc.relevantSegmentsCustom);
      for (const segment of segments) {
        segmentCounts.set(segment, (segmentCounts.get(segment) || 0) + 1);
        console.log(`  👥 Segment: "${segment}"`);
      }
      
      console.log(); // Empty line for readability
    }

    console.log('🔄 Inserting unique values into metadata_custom table...\n');

    // Insert materials
    for (const [value, count] of materialCounts.entries()) {
      await prisma.metadataCustom.upsert({
        where: { customType_value: { customType: 'material', value } },
        update: { count },
        create: { customType: 'material', value, count }
      });
      materialsAdded++;
    }

    // Insert topics
    for (const [value, count] of topicCounts.entries()) {
      await prisma.metadataCustom.upsert({
        where: { customType_value: { customType: 'topic', value } },
        update: { count },
        create: { customType: 'topic', value, count }
      });
      topicsAdded++;
    }

    // Insert segments
    for (const [value, count] of segmentCounts.entries()) {
      await prisma.metadataCustom.upsert({
        where: { customType_value: { customType: 'segment', value } },
        update: { count },
        create: { customType: 'segment', value, count }
      });
      segmentsAdded++;
    }

    console.log('✅ Migration completed successfully!\n');
    console.log('📊 Summary:');
    console.log(`  📝 Materials: ${materialsAdded} unique values`);
    console.log(`  🏷️ Topics: ${topicsAdded} unique values`);
    console.log(`  👥 Segments: ${segmentsAdded} unique values`);
    console.log(`  📄 Total: ${materialsAdded + topicsAdded + segmentsAdded} custom metadata entries\n`);

    // Show top 10 most common values by type
    console.log('🏆 Top 10 Most Common Values:');
    
    console.log('\n📝 Materials:');
    const topMaterials = Array.from(materialCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
    topMaterials.forEach(([value, count], index) => {
      console.log(`  ${index + 1}. "${value}" (${count}x)`);
    });

    console.log('\n🏷️ Topics:');
    const topTopics = Array.from(topicCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
    topTopics.forEach(([value, count], index) => {
      console.log(`  ${index + 1}. "${value}" (${count}x)`);
    });

    console.log('\n👥 Segments:');
    const topSegments = Array.from(segmentCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
    topSegments.forEach(([value, count], index) => {
      console.log(`  ${index + 1}. "${value}" (${count}x)`);
    });

  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

// Run the migration
migrateMetadataCustom();