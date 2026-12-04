import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import type { UserAccount } from '../domain/types';
import { createUser, deleteUser, listUsers, updateUser } from '../domain/user-service';

@Controller('users')
export class UsersController {
  @Get()
  @RequireAnyPermission(['users:view', 'users:manage'])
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
  async create(@Body() body: Parameters<typeof createUser>[0]) {
    return createUser(body);
  }

  @Patch(':id')
  @RequirePermission('users:manage')
  async update(
    @CurrentUser() actor: UserAccount,
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateUser>[1],
  ) {
    return updateUser(id, body, actor.id);
  }

  @Delete(':id')
  @RequirePermission('users:manage')
  async remove(@CurrentUser() actor: UserAccount, @Param('id') id: string) {
    return deleteUser(id, actor.id);
  }
}
