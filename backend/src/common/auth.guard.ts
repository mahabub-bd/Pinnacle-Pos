import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  assertAnyPermission,
  assertPermission,
  getUserFromSessionToken,
  SESSION_COOKIE_NAME,
} from '../domain/auth';
import { AppError } from '../domain/db';
import type { PermissionKey } from '../domain/rbac';
import type { UserAccount } from '../domain/types';

export interface AuthenticatedRequest extends Request {
  user?: UserAccount | null;
}

const REQUIRE_AUTH_KEY = 'pinnacle:require_auth';
const REQUIRE_PERMISSION_KEY = 'pinnacle:require_permission';
const REQUIRE_ANY_PERMISSION_KEY = 'pinnacle:require_any_permission';

export const RequireAuth = () => SetMetadata(REQUIRE_AUTH_KEY, true);

export const RequirePermission = (permission: PermissionKey) =>
  SetMetadata(REQUIRE_PERMISSION_KEY, permission);

export const RequireAnyPermission = (permissions: readonly PermissionKey[]) =>
  SetMetadata(REQUIRE_ANY_PERMISSION_KEY, permissions);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requireAuth = this.reflector.getAllAndOverride<boolean>(REQUIRE_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermission = this.reflector.getAllAndOverride<PermissionKey | undefined>(
      REQUIRE_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiredAnyPermissions = this.reflector.getAllAndOverride<
      readonly PermissionKey[] | undefined
    >(REQUIRE_ANY_PERMISSION_KEY, [context.getHandler(), context.getClass()]);

    if (!requireAuth && !requiredPermission && !requiredAnyPermissions) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME]
        : undefined;

    const user = await getUserFromSessionToken(token);
    req.user = user;

    if (requiredPermission) {
      assertPermission(user, requiredPermission);
      return true;
    }

    if (requiredAnyPermissions) {
      assertAnyPermission(user, requiredAnyPermissions);
      return true;
    }

    if (!user) {
      throw new AppError('Authentication required. Please sign in.', 401);
    }

    return true;
  }
}
