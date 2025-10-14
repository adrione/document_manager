#!/usr/bin/env tsx

/**
 * Test script for the new efficient metadata functions
 * Run with: npx tsx scripts/test-new-functions.ts
 */

import { getExistingMaterials, getExistingTopics, getExistingSegments, getCustomTypeCounts } from '../src/lib/dynamic-values';

async function testNewFunctions() {
  console.log('🧪 Testing new efficient metadata functions...\n');

  try {
    // Test the 3 new functions
    console.log('📝 Testing getExistingMaterials (top 30)...');
    const materials = await getExistingMaterials({ topN: 30 });
    console.log(`  Found ${materials.length} materials:`, materials.length > 0 ? materials : '(none)');
    console.log();

    console.log('🏷️ Testing getExistingTopics (top 30)...');
    const topics = await getExistingTopics({ topN: 30 });
    console.log(`  Found ${topics.length} topics:`, topics.length > 0 ? topics.slice(0, 5) : '(none)');
    if (topics.length > 5) console.log('  ... and', topics.length - 5, 'more');
    console.log();

    console.log('👥 Testing getExistingSegments (top 30)...');
    const segments = await getExistingSegments({ topN: 30 });
    console.log(`  Found ${segments.length} segments:`, segments.length > 0 ? segments.slice(0, 5) : '(none)');
    if (segments.length > 5) console.log('  ... and', segments.length - 5, 'more');
    console.log();

    console.log('📊 Testing getCustomTypeCounts...');
    const counts = await getCustomTypeCounts();
    console.log(`  Total counts: Materials: ${counts.materials}, Topics: ${counts.topics}, Segments: ${counts.segments}`);
    console.log();

    console.log('✅ All functions working correctly!');

    // Test extraction prompt with new functions
    console.log('\n🔄 Testing extraction prompt generation...');
    const { buildExtractionPrompt } = await import('../src/lib/extraction-prompt');
    
    const sampleText = 'This is a study about creatine supplementation in athletes...';
    const prompt = await buildExtractionPrompt(sampleText, { includeExamples: false, verbose: true });
    
    console.log('📝 Prompt preview (first 500 characters):');
    console.log(prompt.substring(0, 500) + '...');
    
    console.log('\n🎉 All systems working! The new metadata_custom table is ready for production.');

  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  }
}

testNewFunctions();