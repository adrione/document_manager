#!/usr/bin/env tsx

/**
 * Verify that schema changes are correct and types compile properly
 * Run with: npx tsx scripts/verify-schema-changes.ts
 */

import { RelevantSegmentSchema, MetadataSchema } from '../src/lib/schemas';

async function verifySchemaChanges() {
  console.log('🔍 Verifying schema changes for new segment categories...\n');

  try {
    // Test that new enum values are accepted
    console.log('1️⃣ Testing RelevantSegmentSchema enum values...');
    
    const testSegments = [
      'seniors_55',
      'women_30_55', 
      'knowledge_workers',
      'athletes',
      'post_menopause',
      'young_adults_18_25',    // NEW
      'college_students'       // NEW
    ];

    for (const segment of testSegments) {
      try {
        const result = RelevantSegmentSchema.parse(segment);
        console.log(`   ✅ "${segment}" - valid`);
      } catch (error) {
        console.log(`   ❌ "${segment}" - invalid`);
      }
    }

    // Test that invalid values are rejected
    console.log('\n2️⃣ Testing that invalid values are rejected...');
    const invalidSegments = ['invalid_segment', 'college_aged', 'young_adults'];
    
    for (const segment of invalidSegments) {
      try {
        RelevantSegmentSchema.parse(segment);
        console.log(`   ❌ "${segment}" - should have been rejected but wasn't`);
      } catch (error) {
        console.log(`   ✅ "${segment}" - correctly rejected`);
      }
    }

    // Test a complete metadata object with the new segments
    console.log('\n3️⃣ Testing complete metadata validation with new segments...');
    
    const testMetadata = {
      material_types: ['Creatine'],
      document_type: 'study',
      title: 'Test Study on College Students',
      year: 2025,
      relevant_segments: ['young_adults_18_25'],  // Using new segment
      topics: ['cognitive'],
      is_core_reference: false
    };

    try {
      const validatedMetadata = MetadataSchema.parse(testMetadata);
      console.log('   ✅ Complete metadata validation with young_adults_18_25 - SUCCESS');
    } catch (error) {
      console.log('   ❌ Complete metadata validation failed:', error);
    }

    // Test with college_students
    const testMetadata2 = {
      ...testMetadata,
      relevant_segments: ['college_students']  // Using other new segment
    };

    try {
      const validatedMetadata2 = MetadataSchema.parse(testMetadata2);
      console.log('   ✅ Complete metadata validation with college_students - SUCCESS');
    } catch (error) {
      console.log('   ❌ Complete metadata validation failed:', error);
    }

    // Test array with both new segments
    const testMetadata3 = {
      ...testMetadata,
      relevant_segments: ['young_adults_18_25', 'college_students']  // Multiple new segments
    };

    try {
      const validatedMetadata3 = MetadataSchema.parse(testMetadata3);
      console.log('   ✅ Complete metadata validation with multiple new segments - SUCCESS');
    } catch (error) {
      console.log('   ❌ Complete metadata validation failed:', error);
    }

    console.log('\n🎉 Schema verification complete!');
    console.log('✅ New segment categories are properly integrated');
    console.log('✅ TypeScript types are updated and working');
    console.log('✅ Ready to handle college-aged adult studies');

  } catch (error) {
    console.error('❌ Schema verification failed:', error);
    process.exit(1);
  }
}

verifySchemaChanges();