import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions } from 'express';
import type { Prisma } from '@prisma/client';
import { AppError } from './db';
import { verifyPassword } from './password';
import { getPrisma } from './prisma';
import { sanitizePermissions, type PermissionKey, userHasAnyPermission, userHasPermission } from './rbac';
import type { UserAccount } from './types';

export const SESSION_COOKIE_NAME = 'pinnacle_pos_session';
const SESSION_TTL_DAYS = 7;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export type UserWithRole = Prisma.UserGetPayload<{ include: { role: true } }>;

export function mapPrismaUser(user: UserWithRole): UserAccount {
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    email: user.email,
    phone: user.phone,
    roleId: user.roleId,
    roleCode: user.role.code,
    roleName: user.role.name,
    permissions: sanitizePermissions(user.role.permissions),
    active: user.active,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export async function getUserFromSessionToken(token: string | undefined): Promise<UserAccount | null> {
  if (!token) return null;

  const db = await getPrisma();
  const tokenHash = hashToken(token);
  const session = await db.userSession.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: { role: true },
      },
    },
  });

  if (!session || session.expiresAt <= new Date() || !session.user.active) {
    return null;
  }

  return mapPrismaUser(session.user);
}

export function assertPermission(user: UserAccount | null, permission: PermissionKey): UserAccount {
  if (!user) {
    throw new AppError('Authentication required. Please sign in.', 401);
  }
  if (!userHasPermission(user.permissions, permission)) {
    throw new AppError(`Access denied: missing permission (${permission}).`, 403);
  }
  return user;
}

export function assertAnyPermission(
  user: UserAccount | null,
  permissions: readonly PermissionKey[],
): UserAccount {
  if (!user) {
    throw new AppError('Authentication required. Please sign in.', 401);
  }
  if (!userHasAnyPermission(user.permissions, permissions)) {
    throw new AppError('Access denied: insufficient role permissions.', 403);
  }
  return user;
}

export async function loginWithCredentials(input: {
  identifier: string;
  password: string;
}): Promise<{ user: UserAccount; token: string; expiresAt: Date }> {
  const identifier = input.identifier.trim().toLowerCase();
  const password = input.password;

  if (!identifier || !password) {
    throw new AppError('Username/email and password are required.', 400);
  }

  const db = await getPrisma();
  return db.$transaction(async (tx) => {
    const found = await tx.user.findFirst({
      where: {
        OR: [
          { username: { equals: identifier, mode: 'insensitive' } },
          { email: { equals: identifier, mode: 'insensitive' } },
        ],
      },
      include: { role: true },
    });

    if (!found) {
      throw new AppError('Invalid username or password.', 401);
    }
    if (!found.active) {
      throw new AppError('This user account is deactivated. Contact an administrator.', 403);
    }
    if (!verifyPassword(password, found.passwordHash)) {
      throw new AppError('Invalid username or password.', 401);
    }

    const token = randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

    await tx.userSession.deleteMany({
      where: { expiresAt: { lte: now } },
    });
    await tx.userSession.create({
      data: {
        tokenHash,
        userId: found.id,
        expiresAt,
        createdAt: now,
      },
    });

    const updated = await tx.user.update({
      where: { id: found.id },
      data: { lastLoginAt: now },
      include: { role: true },
    });

    return { user: mapPrismaUser(updated), token, expiresAt };
  });
}

export async function logoutSessionToken(token: string | undefined): Promise<void> {
  if (!token) return;
  const db = await getPrisma();
  await db.userSession.deleteMany({
    where: { tokenHash: hashToken(token) },
  });
}

function resolveCookieSameSite(): 'lax' | 'strict' | 'none' {
  const raw = process.env.COOKIE_SAME_SITE?.trim().toLowerCase();
  if (raw === 'none' || raw === 'strict' || raw === 'lax') {
    return raw;
  }
  return 'lax';
}

function resolveCookieSecure(sameSite: 'lax' | 'strict' | 'none'): boolean {
  if (sameSite === 'none') {
    // Browsers require Secure=true when SameSite=None
    return true;
  }
  const raw = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

export function getSessionCookieOptions(expiresAt?: Date): CookieOptions {
  const sameSite = resolveCookieSameSite();
  const secure = resolveCookieSecure(sameSite);
  const domain = process.env.COOKIE_DOMAIN?.trim() || undefined;

  return {
    httpOnly: true,
    sameSite,
    secure,
    path: '/',
    ...(domain ? { domain } : {}),
    ...(expiresAt ? { expires: expiresAt } : {}),
  };
}
