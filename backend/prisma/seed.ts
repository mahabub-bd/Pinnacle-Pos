import { config } from 'dotenv';
config({ path: '.env.local' });
config();

import { ensureDbReady, getPool } from '../src/domain/db.ts';
import { prisma } from '../src/domain/prisma.ts';

async function main() {
  await ensureDbReady();
  const [roleCount, userCount, accountCount, productCount] = await Promise.all([
    prisma.role.count(),
    prisma.user.count(),
    prisma.chartAccount.count(),
    prisma.product.count(),
  ]);

  console.log(
    `Prisma seed complete — Roles: ${roleCount}, Users: ${userCount}, Accounts: ${accountCount}, Products: ${productCount}`,
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await getPool().end();
  });
