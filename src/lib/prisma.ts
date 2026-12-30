import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);

export const prisma: PrismaClient | null = hasDatabaseUrl
  ? (globalForPrisma.prisma ??
      new PrismaClient({
        log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
      }))
  : null;

if (prisma && process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export function isDbEnabled(): boolean {
  return prisma !== null;
}
