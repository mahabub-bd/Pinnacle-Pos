import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { RequireAuth } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import {
  getSessionCookieOptions,
  getUserFromSessionToken,
  loginWithCredentials,
  logoutSessionToken,
  SESSION_COOKIE_NAME,
} from '../domain/auth';
import type { UserAccount } from '../domain/types';
import { changeOwnPassword } from '../domain/user-service';

@Controller('auth')
export class AuthController {
  @Get('me')
  async me(@Req() req: Request) {
    const token =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME]
        : undefined;
    const user = await getUserFromSessionToken(token);
    return { user };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: { identifier?: string; username?: string; password?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const identifier = body?.identifier ?? body?.username ?? '';
    const password = body?.password ?? '';

    const { user, token, expiresAt } = await loginWithCredentials({ identifier, password });
    res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
    return { user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME]
        : undefined;
    await logoutSessionToken(token);
    const cookieOptions = getSessionCookieOptions();
    res.clearCookie(SESSION_COOKIE_NAME, cookieOptions);
    return { ok: true };
  }

  @Patch('password')
  @RequireAuth()
  async updatePassword(
    @CurrentUser() user: UserAccount,
    @Body() body: { currentPassword: string; newPassword: string },
  ) {
    return changeOwnPassword(user.id, body);
  }
}
