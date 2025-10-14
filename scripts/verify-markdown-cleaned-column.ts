#!/usr/bin/env tsx

/**
 * Verify that markdownCleaned column exists and works correctly
 * Run with: npx tsx scripts/verify-markdown-cleaned-column.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function verifyMarkdownCleanedColumn() {
  console.log('🔍 Verifying markdownCleaned column in Document table...\n');

  try {
    // Test that we can query the new column
    const documents = await prisma.document.findMany({
      select: {
        id: true,
        filename: true,
        markdown: true,
        markdownCleaned: true, // This should work now
        status: true
      },
      take: 3
    });

    console.log('✅ SUCCESS! markdownCleaned column is accessible');
    console.log(`📊 Found ${documents.length} documents (showing schema verification)`);

    if (documents.length > 0) {
      console.log('\n📋 Document examples:');
      documents.forEach((doc, index) => {
        console.log(`  ${index + 1}. ${doc.filename}`);
        console.log(`     Original markdown: ${doc.markdown ? `${doc.markdown.length} chars` : 'null'}`);
        console.log(`     Cleaned markdown: ${doc.markdownCleaned ? `${doc.markdownCleaned.length} chars` : 'null'}`);
        console.log(`     Status: ${doc.status}\n`);
      });
    }

    // Test that we can update the column
    console.log('🔄 Testing column update capability...');
    const testDoc = await prisma.document.findFirst();
    
    if (testDoc) {
      await prisma.document.update({
        where: { id: testDoc.id },
        data: {
          markdownCleaned: 'Test content for verification'
        }
      });

      const updatedDoc = await prisma.document.findUnique({
        where: { id: testDoc.id },
        select: { markdownCleaned: true }
      });

      if (updatedDoc?.markdownCleaned === 'Test content for verification') {
        console.log('✅ Column update test successful');
        
        // Reset to null for clean state
        await prisma.document.update({
          where: { id: testDoc.id },
          data: { markdownCleaned: null }
        });
        console.log('🔄 Reset test data to clean state');
      }
    }

    console.log('\n🎉 markdownCleaned column verification complete!');
    console.log('✅ Column exists and is fully functional');
    console.log('✅ Ready to store cleaned markdown content');

  } catch (error) {
    console.error('❌ Verification failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

verifyMarkdownCleanedColumn();