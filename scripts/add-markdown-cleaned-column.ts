#!/usr/bin/env tsx

/**
 * Add markdownCleaned column to Document table
 * Run with: npx tsx scripts/add-markdown-cleaned-column.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function addMarkdownCleanedColumn() {
  console.log('🔄 Adding markdownCleaned column to Document table...\n');

  try {
    // Add the new column using raw SQL
    await prisma.$executeRaw`ALTER TABLE Document ADD COLUMN markdownCleaned TEXT;`;
    
    console.log('✅ Successfully added markdownCleaned column to Document table');
    console.log('📋 Column details:');
    console.log('   - Name: markdownCleaned');
    console.log('   - Type: TEXT (nullable)');
    console.log('   - Purpose: Store cleaned version of markdown content');

  } catch (error) {
    if (error instanceof Error && error.message.includes('duplicate column name')) {
      console.log('ℹ️  markdownCleaned column already exists - no action needed');
    } else {
      console.error('❌ Error adding column:', error);
      process.exit(1);
    }
  } finally {
    await prisma.$disconnect();
  }
}

addMarkdownCleanedColumn();