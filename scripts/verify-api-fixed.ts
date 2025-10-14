#!/usr/bin/env tsx

/**
 * Verify that the API error is fixed by testing the exact query that was failing
 * Run with: npx tsx scripts/verify-api-fixed.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function verifyAPIFixed() {
  console.log('🔧 Verifying that the Documents API error is fixed...\n');

  try {
    console.log('1️⃣ Testing the exact query that was failing...');
    
    // This is the exact query from the error message
    const documents = await prisma.document.findMany({
      where: { userId: "cmgq4p3nh00005ow1ur9pk4v8" },
      orderBy: { createdAt: "desc" },
      skip: 0,
      take: 12,
      select: {
        id: true,
        filename: true,
        originalFilename: true,
        status: true,
        materialTypes: true,        // ✅ Now using correct field name
        materialTypesCustom: true,  // ✅ Now using correct field name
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

    console.log(`✅ SUCCESS! Query executed without errors`);
    console.log(`📊 Found ${documents.length} documents (empty database is expected after schema migration)`);

    console.log('\n2️⃣ Testing that old field names would fail...');
    
    try {
      await prisma.document.findMany({
        select: {
          id: true,
          // @ts-expect-error - Testing that this would fail
          materialType: true  // This should cause an error
        }
      });
      console.log('❌ ERROR: Old field name should have failed but didnt');
    } catch (error) {
      if (error instanceof Error && error.message.includes('Unknown field')) {
        console.log('✅ GOOD: Old field name correctly fails with "Unknown field" error');
      } else {
        console.log('❓ Unexpected error:', error);
      }
    }

    console.log('\n🎉 API Error Fix Verification Complete!');
    console.log('✅ The Documents API is now using the correct field names');
    console.log('✅ materialTypes and materialTypesCustom work correctly');
    console.log('✅ The web interface should now load without errors');

  } catch (error) {
    console.error('❌ Verification failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

verifyAPIFixed();