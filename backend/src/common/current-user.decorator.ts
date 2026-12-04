import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { UserAccount } from '../domain/types';
import type { AuthenticatedRequest } from './auth.guard';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): UserAccount => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.user as UserAccount;
  },
);
