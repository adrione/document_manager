/**
 * Migration script: SQLite → PostgreSQL (Supabase)
 * 
 * This script:
 * 1. Exports all data from SQLite
 * 2. Creates PostgreSQL schema
 * 3. Imports data to Supabase
 */

import { PrismaClient as SQLiteClient } from '@prisma/client';
import { PrismaClient as PostgresClient } from '@prisma/client';

async function migrate() {
  console.log('🚀 Starting migration from SQLite to PostgreSQL...\n');

  // Ensure DATABASE_URL is set
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL environment variable is not set. Please check your .env file.');
  }

  // Step 1: Connect to SQLite (old database)
  console.log('📦 Connecting to SQLite database...');
  const sqlite = new SQLiteClient({
    datasources: {
      db: {
        url: 'file:./prisma/dev.db',
      },
    },
  });

  // Step 2: Connect to PostgreSQL (new database)
  console.log('🐘 Connecting to PostgreSQL (Supabase)...');
  console.log(`   Using: ${process.env.DATABASE_URL.replace(/:[^:@]+@/, ':****@')}`);
  const postgres = new PostgresClient({
    datasources: {
      db: {
        url: process.env.DATABASE_URL,
      },
    },
  });

  try {
    // Test connections
    await sqlite.$connect();
    await postgres.$connect();
    console.log('✅ Both databases connected\n');

    // Step 3: Export data from SQLite
    console.log('📤 Exporting data from SQLite...');
    
    const users = await sqlite.user.findMany({
      include: {
        accounts: true,
        sessions: true,
        documents: true,
      },
    });
    console.log(`   Found ${users.length} users`);

    const metadataCustom = await sqlite.metadataCustom.findMany();
    console.log(`   Found ${metadataCustom.length} metadata custom entries`);

    const verificationTokens = await sqlite.verificationToken.findMany();
    console.log(`   Found ${verificationTokens.length} verification tokens\n`);

    // Step 4: Import data to PostgreSQL
    console.log('📥 Importing data to PostgreSQL...\n');

    // Import users and related data
    for (const user of users) {
      console.log(`   Migrating user: ${user.email}`);
      
      // Create user
      await postgres.user.upsert({
        where: { id: user.id },
        update: {},
        create: {
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerified,
          image: user.image,
          password: user.password,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
      });

      // Create accounts
      for (const account of user.accounts) {
        await postgres.account.upsert({
          where: { 
            provider_providerAccountId: {
              provider: account.provider,
              providerAccountId: account.providerAccountId,
            }
          },
          update: {},
          create: {
            id: account.id,
            userId: account.userId,
            type: account.type,
            provider: account.provider,
            providerAccountId: account.providerAccountId,
            refresh_token: account.refresh_token,
            access_token: account.access_token,
            expires_at: account.expires_at,
            token_type: account.token_type,
            scope: account.scope,
            id_token: account.id_token,
            session_state: account.session_state,
          },
        });
      }

      // Create sessions
      for (const session of user.sessions) {
        await postgres.session.upsert({
          where: { id: session.id },
          update: {},
          create: {
            id: session.id,
            sessionToken: session.sessionToken,
            userId: session.userId,
            expires: session.expires,
          },
        });
      }

      // Create documents
      for (const doc of user.documents) {
        await postgres.document.upsert({
          where: { id: doc.id },
          update: {},
          create: {
            id: doc.id,
            filename: doc.filename,
            originalFilename: doc.originalFilename,
            log: doc.log,
            markdown: doc.markdown,
            markdownCleaned: doc.markdownCleaned,
            isQdrantSynced: doc.isQdrantSynced,
            qdrantSyncedErrorMessage: doc.qdrantSyncedErrorMessage,
            materialTypes: doc.materialTypes,
            documentType: doc.documentType,
            title: doc.title,
            year: doc.year,
            relevantSegments: doc.relevantSegments,
            topics: doc.topics,
            status: doc.status,
            jobId: doc.jobId,
            parseTokens: doc.parseTokens,
            parseCostEstimate: doc.parseCostEstimate,
            errorMessage: doc.errorMessage,
            createdAt: doc.createdAt,
            updatedAt: doc.updatedAt,
            userId: doc.userId,
          },
        });
      }
      
      console.log(`   ✅ User ${user.email} migrated with ${user.accounts.length} accounts, ${user.sessions.length} sessions, ${user.documents.length} documents`);
    }

    // Import metadata custom
    console.log('\n   Migrating metadata custom entries...');
    for (const meta of metadataCustom) {
      await postgres.metadataCustom.upsert({
        where: {
          customType_value: {
            customType: meta.customType,
            value: meta.value,
          },
        },
        update: {},
        create: {
          id: meta.id,
          customType: meta.customType,
          value: meta.value,
          count: meta.count,
          createdAt: meta.createdAt,
          updatedAt: meta.updatedAt,
        },
      });
    }
    console.log(`   ✅ ${metadataCustom.length} metadata entries migrated`);

    // Import verification tokens
    console.log('\n   Migrating verification tokens...');
    for (const token of verificationTokens) {
      await postgres.verificationToken.upsert({
        where: {
          identifier_token: {
            identifier: token.identifier,
            token: token.token,
          },
        },
        update: {},
        create: {
          identifier: token.identifier,
          token: token.token,
          expires: token.expires,
        },
      });
    }
    console.log(`   ✅ ${verificationTokens.length} verification tokens migrated`);

    console.log('\n✅ Migration completed successfully!');
    console.log('\n📊 Summary:');
    console.log(`   - Users: ${users.length}`);
    console.log(`   - Documents: ${users.reduce((sum, u) => sum + u.documents.length, 0)}`);
    console.log(`   - Metadata entries: ${metadataCustom.length}`);
    console.log(`   - Verification tokens: ${verificationTokens.length}`);

  } catch (error) {
    console.error('\n❌ Migration failed:', error);
    throw error;
  } finally {
    await sqlite.$disconnect();
    await postgres.$disconnect();
  }
}

// Run migration
migrate()
  .then(() => {
    console.log('\n🎉 All done! Your data is now in Supabase PostgreSQL.');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n💥 Migration error:', error);
    process.exit(1);
  });
