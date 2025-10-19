/**
 * Simple migration script: SQLite → PostgreSQL (Supabase)
 */

import { PrismaClient } from '@prisma/client';
import Database from 'better-sqlite3';

async function migrate() {
  console.log('🚀 Starting migration from SQLite to PostgreSQL...\n');

  // Connect to SQLite
  console.log('📦 Opening SQLite database...');
  const sqlite = new Database('./prisma/dev.db', { readonly: true });

  // Connect to PostgreSQL
  console.log('🐘 Connecting to PostgreSQL (Supabase)...');
  const postgres = new PrismaClient();
  
  try {
    await postgres.$connect();
    console.log('✅ Connected to both databases\n');

    // Export and import users
    console.log('📤 Migrating users...');
    const users = sqlite.prepare('SELECT * FROM User').all() as any[];
    console.log(`   Found ${users.length} users`);
    
    for (const user of users) {
      await postgres.user.upsert({
        where: { id: user.id },
        update: {},
        create: {
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerified ? new Date(user.emailVerified) : null,
          image: user.image,
          password: user.password,
          createdAt: new Date(user.createdAt),
          updatedAt: new Date(user.updatedAt),
        },
      });
    }
    console.log(`✅ Migrated ${users.length} users\n`);

    // Export and import accounts
    console.log('📤 Migrating accounts...');
    const accounts = sqlite.prepare('SELECT * FROM Account').all() as any[];
    console.log(`   Found ${accounts.length} accounts`);
    
    for (const account of accounts) {
      await postgres.account.upsert({
        where: {
          provider_providerAccountId: {
            provider: account.provider,
            providerAccountId: account.providerAccountId,
          },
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
    console.log(`✅ Migrated ${accounts.length} accounts\n`);

    // Export and import sessions
    console.log('📤 Migrating sessions...');
    const sessions = sqlite.prepare('SELECT * FROM Session').all() as any[];
    console.log(`   Found ${sessions.length} sessions`);
    
    for (const session of sessions) {
      await postgres.session.upsert({
        where: { id: session.id },
        update: {},
        create: {
          id: session.id,
          sessionToken: session.sessionToken,
          userId: session.userId,
          expires: new Date(session.expires),
        },
      });
    }
    console.log(`✅ Migrated ${sessions.length} sessions\n`);

    // Export and import documents
    console.log('📤 Migrating documents...');
    const documents = sqlite.prepare('SELECT * FROM Document').all() as any[];
    console.log(`   Found ${documents.length} documents`);
    
    for (const doc of documents) {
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
          isQdrantSynced: doc.isQdrantSynced === 1,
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
          createdAt: new Date(doc.createdAt),
          updatedAt: new Date(doc.updatedAt),
          userId: doc.userId,
        },
      });
    }
    console.log(`✅ Migrated ${documents.length} documents\n`);

    // Export and import metadata custom
    console.log('📤 Migrating metadata custom...');
    const metadataCustom = sqlite.prepare('SELECT * FROM metadata_custom').all() as any[];
    console.log(`   Found ${metadataCustom.length} metadata entries`);
    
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
          createdAt: new Date(meta.createdAt),
          updatedAt: new Date(meta.updatedAt),
        },
      });
    }
    console.log(`✅ Migrated ${metadataCustom.length} metadata entries\n`);

    // Export and import verification tokens
    console.log('📤 Migrating verification tokens...');
    const verificationTokens = sqlite.prepare('SELECT * FROM VerificationToken').all() as any[];
    console.log(`   Found ${verificationTokens.length} verification tokens`);
    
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
          expires: new Date(token.expires),
        },
      });
    }
    console.log(`✅ Migrated ${verificationTokens.length} verification tokens\n`);

    console.log('✅ Migration completed successfully!');
    console.log('\n📊 Summary:');
    console.log(`   - Users: ${users.length}`);
    console.log(`   - Accounts: ${accounts.length}`);
    console.log(`   - Sessions: ${sessions.length}`);
    console.log(`   - Documents: ${documents.length}`);
    console.log(`   - Metadata entries: ${metadataCustom.length}`);
    console.log(`   - Verification tokens: ${verificationTokens.length}`);

  } catch (error) {
    console.error('\n❌ Migration failed:', error);
    throw error;
  } finally {
    sqlite.close();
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
