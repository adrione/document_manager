import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  try {
    console.log('Starting database seeding...');
    
    // Delete existing user if exists
    await prisma.user.deleteMany({
      where: { email: 'admin@example.com' }
    });

    // Hash the password
    const password = 'CHANGE_ME_SEED_PASSWORD';
    const hashedPassword = await bcrypt.hash(password, 12);
    
    console.log('Creating user with hashed password...');
    
    // Create the seeded user
    const user = await prisma.user.create({
      data: {
        email: 'admin@example.com',
        password: hashedPassword,
        name: 'Adrien VE'
      }
    });

    console.log('✅ User seeded successfully:', {
      id: user.id,
      email: user.email,
      name: user.name
    });

    console.log('🔐 Password hash created for: CHANGE_ME_SEED_PASSWORD');
    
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