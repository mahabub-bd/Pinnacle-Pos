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
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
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

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  @Get('me')
  @ApiOperation({ summary: 'Get currently authenticated user (or null if signed out)' })
  @ApiResponse({ status: 200, description: 'Returns `{ user }` for the active session cookie.' })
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
  @ApiOperation({
    summary: 'Sign in with username/email and password',
    description: `Sets the HttpOnly \`${SESSION_COOKIE_NAME}\` session cookie on success.`,
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['password'],
      properties: {
        identifier: { type: 'string', example: 'admin', description: 'Username or email' },
        username: { type: 'string', example: 'admin', description: 'Alias for identifier' },
        password: { type: 'string', format: 'password', example: 'admin123' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Authenticated successfully and session cookie set.' })
  @ApiResponse({ status: 401, description: 'Invalid credentials or inactive account.' })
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
  @ApiOperation({ summary: 'Sign out and clear the active session cookie' })
  @ApiResponse({ status: 200, schema: { example: { ok: true } } })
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
  @ApiCookieAuth(SESSION_COOKIE_NAME)
  @ApiOperation({ summary: 'Change the signed-in user password' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['currentPassword', 'newPassword'],
      properties: {
        currentPassword: { type: 'string', format: 'password' },
        newPassword: { type: 'string', format: 'password', minLength: 6 },
      },
    },
  })
  @ApiResponse({ status: 200, schema: { example: { updated: true } } })
  @ApiResponse({ status: 400, description: 'Current password is incorrect or new password too short.' })
  @ApiResponse({ status: 401, description: 'Authentication required.' })
  async updatePassword(
    @CurrentUser() user: UserAccount,
    @Body() body: { currentPassword: string; newPassword: string },
  ) {
    return changeOwnPassword(user.id, body);
  }
}
