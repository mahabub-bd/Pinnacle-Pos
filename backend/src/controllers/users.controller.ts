import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuditEvent } from '../common/audit.decorator';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import type { UserAccount } from '../domain/types';
import { createUser, deleteUser, listUsers, updateUser } from '../domain/user-service';

@ApiTags('Users')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('users')
export class UsersController {
  @Get()
  @RequireAnyPermission(['users:view', 'users:manage'])
  @ApiOperation({ summary: 'List staff user accounts' })
  @ApiQuery({ name: 'search', required: false, description: 'Search by name, username, or email' })
  @ApiQuery({ name: 'roleId', required: false, description: 'Filter by role ID (or ALL)' })
  @ApiQuery({ name: 'status', required: false, enum: ['all', 'active', 'inactive'] })
  @ApiResponse({ status: 200, description: 'Array of users.' })
  async list(
    @Query('search') search?: string,
    @Query('roleId') roleId?: string,
    @Query('status') statusParam?: string,
  ) {
    const status =
      statusParam === 'active' || statusParam === 'inactive' ? statusParam : 'all';

    return listUsers({
      search: search ?? undefined,
      roleId: roleId ?? undefined,
      status,
    });
  }

  @Post()
  @RequirePermission('users:manage')
  @AuditEvent({
    action: 'USER_CREATE',
    module: 'USERS',
    entityType: 'User',
    getEntityId: ({ response }) => (response as UserAccount | undefined)?.id ?? null,
    getEntityLabel: ({ response, body }) =>
      (response as UserAccount | undefined)?.username ??
      (typeof body.username === 'string' ? body.username : null),
    getSummary: ({ response, body }) => {
      const u = response as UserAccount | undefined;
      return u
        ? `Created staff user ${u.fullName} (@${u.username}, role: ${u.roleName})`
        : `Created staff user "${String(body.username ?? '')}"`;
    },
  })
  @ApiOperation({ summary: 'Create a staff user account' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['fullName', 'username', 'password', 'roleId'],
      properties: {
        fullName: { type: 'string', example: 'Nadia Islam' },
        username: { type: 'string', example: 'nadia.pos' },
        email: { type: 'string', example: 'nadia@pinnaclemart.app' },
        phone: { type: 'string', example: '+8801712345678' },
        password: { type: 'string', format: 'password', minLength: 6 },
        roleId: { type: 'string', example: 'role_cashier' },
        active: { type: 'boolean', example: true },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'User account created.' })
  async create(@Body() body: Parameters<typeof createUser>[0]) {
    return createUser(body);
  }

  @Patch(':id')
  @RequirePermission('users:manage')
  @AuditEvent({
    action: 'USER_UPDATE',
    module: 'USERS',
    entityType: 'User',
    getEntityId: ({ params, response }) =>
      (response as UserAccount | undefined)?.id ?? params.id ?? null,
    getEntityLabel: ({ response }) => (response as UserAccount | undefined)?.username ?? null,
    getSummary: ({ params, response }) => {
      const u = response as UserAccount | undefined;
      return u
        ? `Updated staff user ${u.fullName} (@${u.username}, active: ${u.active})`
        : `Updated staff user ${params.id}`;
    },
  })
  @ApiOperation({ summary: 'Update a staff user account' })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        fullName: { type: 'string' },
        username: { type: 'string' },
        email: { type: 'string', nullable: true },
        phone: { type: 'string', nullable: true },
        roleId: { type: 'string' },
        active: { type: 'boolean' },
        password: { type: 'string', format: 'password', minLength: 6 },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'User account updated.' })
  async update(
    @CurrentUser() actor: UserAccount,
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateUser>[1],
  ) {
    return updateUser(id, body, actor.id);
  }

  @Delete(':id')
  @RequirePermission('users:manage')
  @AuditEvent({
    action: 'USER_DELETE',
    module: 'USERS',
    entityType: 'User',
    getEntityId: ({ params }) => params.id ?? null,
    getSummary: ({ params }) => `Deleted staff user ${params.id}`,
  })
  @ApiOperation({ summary: 'Delete a staff user account' })
  @ApiParam({ name: 'id', description: 'User ID' })
  @ApiResponse({ status: 200, schema: { example: { deleted: true } } })
  async remove(@CurrentUser() actor: UserAccount, @Param('id') id: string) {
    return deleteUser(id, actor.id);
  }
}
