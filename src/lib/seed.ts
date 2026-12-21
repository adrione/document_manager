import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  try {
    console.log('Starting database seeding...');
    
    const email = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (!password) {
      throw new Error('SEED_ADMIN_PASSWORD must be set to seed the admin user');
    }

    // Delete existing user if exists
    await prisma.user.deleteMany({
      where: { email }
    });

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 12);
    
    console.log('Creating user with hashed password...');
    
    // Create the seeded user
    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name: 'Admin'
      }
    });

    console.log('✅ User seeded successfully:', {
      id: user.id,
      email: user.email,
      name: user.name
    });

  } catch (error) {
    console.error('❌ Error seeding database:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .catch((error) => {
    console.error('Fatal error during seeding:', error);
    process.exit(1);
  });