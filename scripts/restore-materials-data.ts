#!/usr/bin/env tsx

/**
 * Script to restore material data in the new array format
 * Run with: npx tsx scripts/restore-materials-data.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function restoreMaterialsData() {
  console.log('🔄 Restoring materials data in new array format...\n');

  try {
    // Hardcoded data from the previous analysis
    const conversions = [
      {
        title: 'Effect of creatine on improving a person\'s physical performance: A literature review',
        materialTypes: '["Creatine"]',
        materialTypesCustom: null
      },
      {
        title: 'Combined creatine and HMB co-supplementation improves functional strength independent of muscle mass in physically active older adults: a randomized crossover trial',
        materialTypes: '["Creatine","HMB"]',
        materialTypesCustom: null
      }
    ];

    for (const conversion of conversions) {
      console.log(`📋 Restoring: ${conversion.title.substring(0, 50)}...`);
      
      // Find the document by title
      const document = await prisma.document.findFirst({
        where: { title: conversion.title }
      });

      if (document) {
        await prisma.document.update({
          where: { id: document.id },
          data: {
            materialTypes: conversion.materialTypes,
            materialTypesCustom: conversion.materialTypesCustom
          }
        });
        
        console.log(`  ✅ Updated: materialTypes=${conversion.materialTypes}`);
        
        // Also update metadata_custom table with individual materials
        if (conversion.materialTypes) {
          const materials = JSON.parse(conversion.materialTypes);
          console.log(`  🔄 Updating metadata_custom with materials: ${materials.join(', ')}`);
          
          for (const material of materials) {
            await prisma.metadataCustom.upsert({
              where: { customType_value: { customType: 'material', value: material } },
              update: { count: { increment: 1 } },
              create: { customType: 'material', value: material, count: 1 }
            });
            console.log(`    📝 Material: "${material}"`);
          }
        }
      } else {
        console.log('  ❌ Document not found!');
      }
      
      console.log();
    }

    console.log('✅ Data restoration complete!');
    
    // Verify the results
    console.log('🔍 Verification:');
    const documentsWithMaterials = await prisma.document.findMany({
      where: {
        OR: [
          { materialTypes: { not: null } },
          { materialTypesCustom: { not: null } }
        ]
      },
      select: {
        title: true,
        materialTypes: true,
        materialTypesCustom: true
      }
    });

    documentsWithMaterials.forEach((doc, index) => {
      console.log(`  ${index + 1}. ${doc.title?.substring(0, 50)}...`);
      console.log(`     materialTypes: ${doc.materialTypes}`);
      console.log(`     materialTypesCustom: ${doc.materialTypesCustom}`);
    });

  } catch (error) {
    console.error('❌ Restoration failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

restoreMaterialsData();