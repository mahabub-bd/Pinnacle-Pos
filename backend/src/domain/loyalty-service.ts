import { AppError, newId } from './db';
import { getPrisma, withPrismaTransaction } from './prisma';
import type { RewardPointTransaction, RewardPointTransactionType } from './types';

export async function getCustomerPointsDetail(customerId: string): Promise<{
  customer: {
    id: string;
    name: string;
    phone: string | null;
    rewardPoints: number;
    lifetimeEarnedPoints: number;
    lifetimeRedeemedPoints: number;
  };
  transactions: RewardPointTransaction[];
}> {
  const db = await getPrisma();
  const customer = await db.customer.findUnique({
    where: { id: customerId },
    select: {
      id: true,
      name: true,
      phone: true,
      rewardPoints: true,
      lifetimeEarnedPoints: true,
      lifetimeRedeemedPoints: true,
    },
  });
  if (!customer) throw new AppError('Customer not found.', 404);

  const txRows = await db.rewardPointTransaction.findMany({
    where: { customerId },
    include: { sale: { select: { receiptNo: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return {
    customer,
    transactions: txRows.map((t) => ({
      id: t.id,
      customerId: t.customerId,
      customerName: customer.name,
      saleId: t.saleId,
      receiptNo: t.sale?.receiptNo ?? null,
      type: t.type as RewardPointTransactionType,
      pointsDelta: t.pointsDelta,
      balanceAfter: t.balanceAfter,
      valueMinor: Number(t.valueMinor),
      note: t.note,
      createdBy: t.createdBy,
      createdAt: t.createdAt.toISOString(),
    })),
  };
}

export async function adjustCustomerPoints(input: {
  customerId: string;
  pointsDelta: number;
  note: string;
  actorName: string;
}): Promise<{
  customer: {
    id: string;
    name: string;
    phone: string | null;
    rewardPoints: number;
    lifetimeEarnedPoints: number;
    lifetimeRedeemedPoints: number;
  };
  transactions: RewardPointTransaction[];
}> {
  if (!Number.isInteger(input.pointsDelta) || input.pointsDelta === 0) {
    throw new AppError('Point adjustment must be a non-zero integer.');
  }
  const note = input.note.trim();
  if (!note) {
    throw new AppError('Reason / note is required for point adjustment.');
  }

  await withPrismaTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM customers WHERE id = ${input.customerId} FOR UPDATE`;
    const customer = await tx.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true, rewardPoints: true },
    });
    if (!customer) throw new AppError('Customer not found.', 404);

    const nextBalance = customer.rewardPoints + input.pointsDelta;
    if (nextBalance < 0) {
      throw new AppError(
        `Cannot reduce points below zero (current balance: ${customer.rewardPoints} pts).`,
        400,
      );
    }

    await tx.customer.update({
      where: { id: customer.id },
      data: {
        rewardPoints: nextBalance,
        ...(input.pointsDelta > 0
          ? { lifetimeEarnedPoints: { increment: input.pointsDelta } }
          : {}),
      },
    });

    await tx.rewardPointTransaction.create({
      data: {
        id: newId('rpt'),
        customerId: customer.id,
        type: 'ADJUSTMENT',
        pointsDelta: input.pointsDelta,
        balanceAfter: nextBalance,
        valueMinor: 0n,
        note,
        createdBy: input.actorName,
      },
    });
  });

  return getCustomerPointsDetail(input.customerId);
}
