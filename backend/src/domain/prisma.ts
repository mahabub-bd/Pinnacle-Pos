import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@prisma/client';
import { ensureDbReady, getPool } from './db';

export type PrismaTx = Prisma.TransactionClient;
export type PrismaLike = PrismaClient | PrismaTx;

declare global {
  // eslint-disable-next-line no-var
  var __pinnaclePrisma: PrismaClient | undefined;
}

function createPrismaClient(): PrismaClient {
  const pool = getPool();
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export const prisma: PrismaClient =
  globalThis.__pinnaclePrisma ?? (globalThis.__pinnaclePrisma = createPrismaClient());

/**
 * Ensures the PostgreSQL schema & default seed data are initialized,
 * then returns the shared Prisma 7 client instance.
 */
export async function getPrisma(): Promise<PrismaClient> {
  await ensureDbReady();
  return prisma;
}

/**
 * Executes a callback inside a Prisma interactive transaction.
 */
export async function withPrismaTransaction<T>(
  fn: (tx: PrismaTx) => Promise<T>,
): Promise<T> {
  const db = await getPrisma();
  return db.$transaction(fn, { timeout: 15000 });
}
