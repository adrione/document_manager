#!/usr/bin/env tsx

/**
 * Test script to verify the documents API works after schema update
 * Run with: npx tsx scripts/test-documents-api.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function testDocumentsAPI() {
  console.log('🧪 Testing Documents API after schema update...\n');

  try {
    console.log('1️⃣ Testing direct database query...');
    
    // Simulate what the API does
    const where = { userId: "cmgq4p3nh00005ow1ur9pk4v8" };
    
    const documents = await prisma.document.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: 0,
      take: 12,
      select: {
        id: true,
        filename: true,
        originalFilename: true,
        status: true,
        materialTypes: true,          // New field
        materialTypesCustom: true,    // New field
        documentType: true,
        title: true,
        year: true,
        isCoreReference: true,
        parseTokens: true,
        parseCostEstimate: true,
        driveFileId: true,
        driveWebViewLink: true,
        errorMessage: true,
        createdAt: true,
        updatedAt: true
      }
    });

    console.log(`✅ Query successful! Found ${documents.length} documents`);
    
    documents.forEach((doc, index) => {
      console.log(`\n${index + 1}. ${doc.title || doc.originalFilename}`);
      console.log(`   📝 materialTypes: ${doc.materialTypes || 'null'}`);
      console.log(`   📝 materialTypesCustom: ${doc.materialTypesCustom || 'null'}`);
      console.log(`   📊 Status: ${doc.status}`);
    });

    console.log('\n2️⃣ Testing material filtering...');
    
    // Test material filtering
    const creatineFilter = {
      userId: "cmgq4p3nh00005ow1ur9pk4v8",
      AND: [
        {
          OR: [
            { materialTypes: { contains: "Creatine" } },
            { materialTypesCustom: { contains: "Creatine" } }
          ]
        }
      ]
    };

    const creatineDocs = await prisma.document.findMany({
      where: creatineFilter,
      select: { id: true, title: true, materialTypes: true }
    });

    console.log(`✅ Creatine filter works! Found ${creatineDocs.length} documents containing Creatine`);
    
    if (creatineDocs.length > 0) {
      creatineDocs.forEach(doc => {
        console.log(`   - ${doc.title}: ${doc.materialTypes}`);
      });
    }

    console.log('\n🎉 Documents API is now working correctly with material arrays!');

  } catch (error) {
    console.error('❌ Test failed:', error);
    
    if (error instanceof Error && error.message.includes('Unknown field')) {
      console.log('\n💡 Hint: You may need to regenerate the Prisma client:');
      console.log('   npx prisma generate');
    }
    
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

testDocumentsAPI();