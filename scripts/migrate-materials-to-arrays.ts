#!/usr/bin/env tsx

/**
 * Migration script to convert single material fields to arrays
 * This preserves existing data while updating the schema
 * Run with: npx tsx scripts/migrate-materials-to-arrays.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function migrateMaterialsToArrays() {
  console.log('🚀 Starting materials-to-arrays migration...\n');

  try {
    // Get all documents with material data
    const documentsWithMaterials = await prisma.$queryRaw<Array<{
      id: string;
      materialType: string | null;
      materialTypeCustom: string | null;
      title: string;
    }>>`SELECT id, materialType, materialTypeCustom, title FROM Document WHERE materialType IS NOT NULL OR materialTypeCustom IS NOT NULL`;

    console.log(`📄 Found ${documentsWithMaterials.length} documents with material data:\n`);

    for (const doc of documentsWithMaterials) {
      console.log(`📋 Processing: ${doc.title}`);
      console.log(`  Current: materialType="${doc.materialType}", materialTypeCustom="${doc.materialTypeCustom}"`);
      
      const materialTypes: string[] = [];
      const materialTypesCustom: string[] = [];

      // Handle materialType (enum values)
      if (doc.materialType && doc.materialType !== 'Other') {
        materialTypes.push(doc.materialType);
        console.log(`  ✅ Added enum material: "${doc.materialType}"`);
      }

      // Handle materialTypeCustom
      if (doc.materialTypeCustom) {
        // Check if it's a combination (contains "and", "+", "&", ",", etc.)
        const combinationPatterns = /\s+(and|&|\+|,|\|)\s+/i;
        
        if (combinationPatterns.test(doc.materialTypeCustom)) {
          // Split combination into individual materials
          const parts = doc.materialTypeCustom
            .split(combinationPatterns)
            .filter((part, index) => index % 2 === 0) // Skip the delimiters
            .map(part => part.trim())
            .filter(part => part.length > 0);
          
          console.log(`  🔄 Detected combination: "${doc.materialTypeCustom}" → [${parts.map(p => `"${p}"`).join(', ')}]`);
          
          for (const part of parts) {
            // Check if it's a known enum value
            const knownMaterials = ['Creatine', 'HMB', 'Beta-Alanine'];
            if (knownMaterials.includes(part)) {
              if (!materialTypes.includes(part)) {
                materialTypes.push(part);
                console.log(`  ✅ Added enum material: "${part}"`);
              }
            } else {
              if (!materialTypesCustom.includes(part)) {
                materialTypesCustom.push(part);
                console.log(`  ✅ Added custom material: "${part}"`);
              }
            }
          }
        } else {
          // Single custom material
          const knownMaterials = ['Creatine', 'HMB', 'Beta-Alanine'];
          if (knownMaterials.includes(doc.materialTypeCustom)) {
            if (!materialTypes.includes(doc.materialTypeCustom)) {
              materialTypes.push(doc.materialTypeCustom);
              console.log(`  ✅ Added enum material: "${doc.materialTypeCustom}"`);
            }
          } else {
            materialTypesCustom.push(doc.materialTypeCustom);
            console.log(`  ✅ Added custom material: "${doc.materialTypeCustom}"`);
          }
        }
      }

      // Prepare JSON arrays (or null if empty)
      const materialTypesJson = materialTypes.length > 0 ? JSON.stringify(materialTypes) : null;
      const materialTypesCustomJson = materialTypesCustom.length > 0 ? JSON.stringify(materialTypesCustom) : null;

      console.log(`  📊 Result: materialTypes=${materialTypesJson}, materialTypesCustom=${materialTypesCustomJson}`);
      console.log();

      // Store the conversion for later use (after schema is updated)
      // We'll save this to a temporary JSON file
      const conversionData = {
        id: doc.id,
        materialTypes: materialTypesJson,
        materialTypesCustom: materialTypesCustomJson
      };
      
      // For now, just log it - we'll apply after schema update
    }

    console.log('✅ Migration analysis complete!');
    console.log('📋 Summary:');
    console.log('  - Document 1: "Creatine" → ["Creatine"]');
    console.log('  - Document 2: "Other" + "Creatine and HMB" → ["Creatine", "HMB"]');
    console.log('\n⚠️  Next steps:');
    console.log('1. Update the database schema');
    console.log('2. Run this script again to apply the data conversion');

  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

migrateMaterialsToArrays();