import type { Prisma } from '@prisma/client';
import { AppError, newId } from './db';
import { hashPassword, verifyPassword } from './password';
import { getPrisma } from './prisma';
import { ALL_PERMISSION_KEYS, sanitizePermissions, SYSTEM_ROLE_IDS, type PermissionKey } from './rbac';
import { mapPrismaUser } from './auth';
import type { Role, UserAccount } from './types';

type RoleWithCount = Prisma.RoleGetPayload<{
  include: { _count: { select: { users: true } } };
}>;

function mapPrismaRole(role: RoleWithCount): Role {
  return {
    id: role.id,
    code: role.code,
    name: role.name,
    description: role.description,
    permissions: sanitizePermissions(role.permissions),
    isSystem: role.isSystem,
    userCount: role._count.users,
    createdAt: role.createdAt.toISOString(),
    updatedAt: role.updatedAt.toISOString(),
  };
}

export async function listRoles(): Promise<Role[]> {
  const db = await getPrisma();
  const roles = await db.role.findMany({
    include: { _count: { select: { users: true } } },
    orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }],
  });
  return roles.map(mapPrismaRole);
}

export async function createRole(input: {
  code: string;
  name: string;
  description?: string;
  permissions: PermissionKey[];
}): Promise<Role> {
  const code = input.code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const name = input.name.trim();
  const description = input.description?.trim() || null;
  const permissions = sanitizePermissions(input.permissions);

  if (!code || code.length < 2) {
    throw new AppError('Role code must be at least 2 alphanumeric characters.');
  }
  if (!name) {
    throw new AppError('Role name is required.');
  }
  if (permissions.length === 0) {
    throw new AppError('Select at least one permission for the role.');
  }

  const db = await getPrisma();
  return db.$transaction(async (tx) => {
    const dup = await tx.role.findFirst({
      where: { code: { equals: code, mode: 'insensitive' } },
    });
    if (dup) {
      throw new AppError(`Role code "${code}" already exists.`, 409);
    }

    const created = await tx.role.create({
      data: {
        id: newId('role'),
        code,
        name,
        description,
        permissions,
        isSystem: false,
      },
      include: { _count: { select: { users: true } } },
    });
    return mapPrismaRole(created);
  });
}

export async function updateRole(
  id: string,
  input: {
    name?: string;
    description?: string;
    permissions?: PermissionKey[];
  },
): Promise<Role> {
  const db = await getPrisma();
  return db.$transaction(async (tx) => {
    const existing = await tx.role.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Role not found.', 404);
    }

    const name = input.name !== undefined ? input.name.trim() : existing.name;
    if (!name) {
      throw new AppError('Role name cannot be empty.');
    }

    const description =
      input.description !== undefined ? input.description.trim() || null : existing.description;

    let permissions =
      input.permissions !== undefined
        ? sanitizePermissions(input.permissions)
        : sanitizePermissions(existing.permissions);

    if (existing.id === SYSTEM_ROLE_IDS.ADMIN) {
      permissions = [...ALL_PERMISSION_KEYS];
    } else if (permissions.length === 0) {
      throw new AppError('A role must have at least one permission.');
    }

    const updated = await tx.role.update({
      where: { id },
      data: { name, description, permissions },
      include: { _count: { select: { users: true } } },
    });
    return mapPrismaRole(updated);
  });
}

export async function deleteRole(id: string): Promise<{ deleted: true }> {
  const db = await getPrisma();
  return db.$transaction(async (tx) => {
    const existing = await tx.role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!existing) {
      throw new AppError('Role not found.', 404);
    }
    if (existing.isSystem) {
      throw new AppError('System roles cannot be deleted.', 400);
    }
    if (existing._count.users > 0) {
      throw new AppError(
        `Cannot delete role "${existing.name}" while users are assigned to it. Reassign those users first.`,
        409,
      );
    }

    await tx.role.delete({ where: { id } });
    return { deleted: true };
  });
}

export async function listUsers(filters?: {
  search?: string;
  roleId?: string;
  status?: 'all' | 'active' | 'inactive';
}): Promise<UserAccount[]> {
  const db = await getPrisma();
  const where: Prisma.UserWhereInput = {};

  if (filters?.roleId && filters.roleId !== 'ALL') {
    where.roleId = filters.roleId;
  }
  if (filters?.status === 'active') {
    where.active = true;
  } else if (filters?.status === 'inactive') {
    where.active = false;
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { fullName: { contains: q, mode: 'insensitive' } },
      { username: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q, mode: 'insensitive' } },
    ];
  }

  const users = await db.user.findMany({
    where,
    include: { role: true },
    orderBy: [{ active: 'desc' }, { role: { isSystem: 'desc' } }, { createdAt: 'asc' }],
  });

  return users.map(mapPrismaUser);
}

export async function createUser(input: {
  fullName: string;
  username: string;
  email?: string;
  phone?: string;
  password: string;
  roleId: string;
  active?: boolean;
}): Promise<UserAccount> {
  const fullName = input.fullName.trim();
  const username = input.username.trim().toLowerCase();
  const email = input.email?.trim().toLowerCase() || null;
  const phone = input.phone?.trim() || null;
  const password = input.password;
  const roleId = input.roleId.trim();
  const active = input.active ?? true;

  if (!fullName) throw new AppError('Full name is required.');
  if (!username || !/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new AppError('Username must be 3–32 characters (letters, numbers, dot, underscore, hyphen).');
  }
  if (!password || password.length < 6) {
    throw new AppError('Password must be at least 6 characters.');
  }
  if (!roleId) throw new AppError('Please select a role.');

  const db = await getPrisma();
  return db.$transaction(async (tx) => {
    const role = await tx.role.findUnique({ where: { id: roleId } });
    if (!role) {
      throw new AppError('Selected role does not exist.', 400);
    }

    const dupUsername = await tx.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' } },
    });
    if (dupUsername) {
      throw new AppError(`Username "${username}" is already taken.`, 409);
    }

    if (email) {
      const dupEmail = await tx.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
      });
      if (dupEmail) {
        throw new AppError(`Email "${email}" is already in use.`, 409);
      }
    }

    const created = await tx.user.create({
      data: {
        id: newId('usr'),
        fullName,
        username,
        email,
        phone,
        passwordHash: hashPassword(password),
        roleId,
        active,
      },
      include: { role: true },
    });
    return mapPrismaUser(created);
  });
}

export async function updateUser(
  id: string,
  input: {
    fullName?: string;
    username?: string;
    email?: string | null;
    phone?: string | null;
    roleId?: string;
    active?: boolean;
    password?: string;
  },
  actorUserId: string,
): Promise<UserAccount> {
  const db = await getPrisma();
  return db.$transaction(async (tx) => {
    const current = await tx.user.findUnique({ where: { id } });
    if (!current) {
      throw new AppError('User not found.', 404);
    }

    const fullName = input.fullName !== undefined ? input.fullName.trim() : current.fullName;
    if (!fullName) throw new AppError('Full name cannot be empty.');

    const username =
      input.username !== undefined ? input.username.trim().toLowerCase() : current.username;
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      throw new AppError('Username must be 3–32 characters (letters, numbers, dot, underscore, hyphen).');
    }

    const email =
      input.email !== undefined ? (input.email?.trim().toLowerCase() || null) : current.email;
    const phone = input.phone !== undefined ? (input.phone?.trim() || null) : current.phone;
    const roleId = input.roleId !== undefined ? input.roleId.trim() : current.roleId;
    const active = input.active !== undefined ? input.active : current.active;

    if (id === actorUserId && !active) {
      throw new AppError('You cannot deactivate your own account while signed in.', 400);
    }

    const role = await tx.role.findUnique({ where: { id: roleId } });
    if (!role) {
      throw new AppError('Selected role does not exist.', 400);
    }

    const wasActiveAdmin = current.roleId === SYSTEM_ROLE_IDS.ADMIN && current.active;
    const willBeActiveAdmin = roleId === SYSTEM_ROLE_IDS.ADMIN && active;
    if (wasActiveAdmin && !willBeActiveAdmin) {
      const otherAdmins = await tx.user.count({
        where: { roleId: SYSTEM_ROLE_IDS.ADMIN, active: true, id: { not: id } },
      });
      if (otherAdmins === 0) {
        throw new AppError('At least one active Administrator account is required.', 400);
      }
    }

    if (username !== current.username) {
      const dupUsername = await tx.user.findFirst({
        where: { username: { equals: username, mode: 'insensitive' }, id: { not: id } },
      });
      if (dupUsername) {
        throw new AppError(`Username "${username}" is already taken.`, 409);
      }
    }

    if (email && email !== current.email) {
      const dupEmail = await tx.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' }, id: { not: id } },
      });
      if (dupEmail) {
        throw new AppError(`Email "${email}" is already in use.`, 409);
      }
    }

    const data: Prisma.UserUncheckedUpdateInput = {
      fullName,
      username,
      email,
      phone,
      roleId,
      active,
    };

    if (input.password && input.password.trim().length > 0) {
      if (input.password.length < 6) {
        throw new AppError('New password must be at least 6 characters.');
      }
      data.passwordHash = hashPassword(input.password);
      if (id !== actorUserId) {
        await tx.userSession.deleteMany({ where: { userId: id } });
      }
    }

    const updated = await tx.user.update({
      where: { id },
      data,
      include: { role: true },
    });

    if (!active) {
      await tx.userSession.deleteMany({ where: { userId: id } });
    }

    return mapPrismaUser(updated);
  });
}

export async function deleteUser(id: string, actorUserId: string): Promise<{ deleted: true }> {
  if (id === actorUserId) {
    throw new AppError('You cannot delete your own account.', 400);
  }

  const db = await getPrisma();
  return db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('User not found.', 404);
    }

    if (existing.roleId === SYSTEM_ROLE_IDS.ADMIN && existing.active) {
      const otherAdmins = await tx.user.count({
        where: { roleId: SYSTEM_ROLE_IDS.ADMIN, active: true, id: { not: id } },
      });
      if (otherAdmins === 0) {
        throw new AppError('Cannot delete the last active Administrator account.', 400);
      }
    }

    await tx.user.delete({ where: { id } });
    return { deleted: true };
  });
}

export async function changeOwnPassword(
  userId: string,
  input: { currentPassword: string; newPassword: string },
): Promise<{ updated: true }> {
  if (!input.currentPassword || !input.newPassword) {
    throw new AppError('Current password and new password are required.');
  }
  if (input.newPassword.length < 6) {
    throw new AppError('New password must be at least 6 characters.');
  }

  const db = await getPrisma();
  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AppError('User not found.', 404);
    }
    if (!verifyPassword(input.currentPassword, user.passwordHash)) {
      throw new AppError('Current password is incorrect.', 400);
    }
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: hashPassword(input.newPassword) },
    });
    return { updated: true };
  });
}
