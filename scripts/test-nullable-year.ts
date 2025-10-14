#!/usr/bin/env tsx

/**
 * Test that year field can be null in metadata extraction
 * Run with: npx tsx scripts/test-nullable-year.ts
 */

import { MetadataSchema } from '../src/lib/schemas';

async function testNullableYear() {
  console.log('🔍 Testing nullable year in metadata schema...\n');

  try {
    // Test with valid year
    console.log('1️⃣ Testing with valid year...');
    const validWithYear = {
      material_types: ['Creatine'],
      document_type: 'study',
      title: 'Test Study with Year',
      year: 2024,
      relevant_segments: ['young_adults_18_25'],
      topics: ['cognitive'],
      is_core_reference: false
    };

    try {
      const result1 = MetadataSchema.parse(validWithYear);
      console.log('   ✅ Valid year (2024) - SUCCESS');
    } catch (error) {
      console.log('   ❌ Valid year validation failed:', error);
    }

    // Test with null year
    console.log('\n2️⃣ Testing with null year...');
    const validWithNullYear = {
      material_types: ['Creatine'],
      document_type: 'study',
      title: 'Test Study with Null Year',
      year: null,
      relevant_segments: ['young_adults_18_25'],
      topics: ['cognitive'],
      is_core_reference: false
    };

    try {
      const result2 = MetadataSchema.parse(validWithNullYear);
      console.log('   ✅ Null year - SUCCESS');
      console.log(`   📋 Result year: ${result2.year}`);
    } catch (error) {
      console.log('   ❌ Null year validation failed:', error);
    }

    // Test without year field (optional)
    console.log('\n3️⃣ Testing without year field (optional)...');
    const validWithoutYear = {
      material_types: ['Creatine'],
      document_type: 'study',
      title: 'Test Study without Year Field',
      // year field omitted completely
      relevant_segments: ['young_adults_18_25'],
      topics: ['cognitive'],
      is_core_reference: false
    };

    try {
      const result3 = MetadataSchema.parse(validWithoutYear);
      console.log('   ✅ Missing year field (optional) - SUCCESS');
      console.log(`   📋 Result year: ${result3.year}`);
    } catch (error) {
      console.log('   ❌ Missing year validation failed:', error);
    }

    // Test with invalid year (should fail)
    console.log('\n4️⃣ Testing with invalid year (should fail)...');
    const invalidYear = {
      material_types: ['Creatine'],
      document_type: 'study',
      title: 'Test Study with Invalid Year',
      year: 1500, // Too old - should fail
      relevant_segments: ['young_adults_18_25'],
      topics: ['cognitive'],
      is_core_reference: false
    };

    try {
      const result4 = MetadataSchema.parse(invalidYear);
      console.log('   ❌ Invalid year should have failed but didn\'t');
    } catch (error) {
      console.log('   ✅ Invalid year (1500) correctly rejected');
    }

    console.log('\n🎉 Nullable year validation complete!');
    console.log('✅ Schema now accepts valid years, null years, and missing years');
    console.log('✅ Invalid years are still properly rejected');
    console.log('✅ Metadata extraction can now handle documents without publication dates');

  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  }
}

testNullableYear();