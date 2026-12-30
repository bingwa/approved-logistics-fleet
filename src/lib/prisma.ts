// src/lib/prisma.ts
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
};

const prisma = globalForPrisma.prisma ?? new PrismaClient({
  log: ['error'],
  // A new connection to a distant database can take seconds (from Kenya to Frankfurt, two to ten),
  // well past Prisma's two-second default, so a save waits for one instead of failing.
  transactionOptions: { maxWait: 20000, timeout: 20000 },
});

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export default prisma;
