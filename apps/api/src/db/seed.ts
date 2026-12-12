import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';

export async function seedDatabase(): Promise<void> {
  const email = env.DEMO_USER_EMAIL.toLowerCase();
  const passwordHash = await bcrypt.hash(env.DEMO_USER_PASSWORD, 10);

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      passwordHash,
    },
    create: {
      email,
      passwordHash,
      name: 'PostPilot Demo Marketer',
    },
  });

  const existingBusinesses = await prisma.business.count({
    where: { userId: user.id },
  });

  if (existingBusinesses === 0) {
    await prisma.business.create({
      data: {
        userId: user.id,
        name: 'Verdant Roast Coffee',
        industry: 'Specialty Coffee & Roastery',
        description:
          'Small-batch single-origin coffee roasted weekly in Portland. Ethically sourced from family farms, compostable packaging, and local cafe subscription delivery.',
        defaultTone: 'friendly',
      },
    });
  }

  logger.info({ email }, 'Database seed completed');
}

// Run when invoked directly via tsx/node
const isMain = process.argv[1]?.includes('seed');
if (isMain) {
  seedDatabase()
    .then(async () => {
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      logger.error({ err }, 'Database seed failed');
      await prisma.$disconnect();
      process.exit(1);
    });
}
