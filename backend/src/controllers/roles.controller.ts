import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { createRole, deleteRole, listRoles, updateRole } from '../domain/user-service';

@Controller('roles')
export class RolesController {
  @Get()
  @RequireAnyPermission(['users:view', 'users:manage'])
  async list() {
    return listRoles();
  }

  @Post()
  @RequirePermission('users:manage')
  async create(@Body() body: Parameters<typeof createRole>[0]) {
    return createRole(body);
  }

  @Patch(':id')
  @RequirePermission('users:manage')
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateRole>[1],
  ) {
    return updateRole(id, body);
  }

  @Delete(':id')
  @RequirePermission('users:manage')
  async remove(@Param('id') id: string) {
    return deleteRole(id);
  }
}
