import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import { createRole, deleteRole, listRoles, updateRole } from '../domain/user-service';

@ApiTags('Roles')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('roles')
export class RolesController {
  @Get()
  @RequireAnyPermission(['users:view', 'users:manage'])
  @ApiOperation({ summary: 'List RBAC roles and their assigned permissions' })
  @ApiResponse({ status: 200, description: 'Array of roles.' })
  async list() {
    return listRoles();
  }

  @Post()
  @RequirePermission('users:manage')
  @ApiOperation({ summary: 'Create a custom RBAC role' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['code', 'name', 'permissions'],
      properties: {
        code: { type: 'string', example: 'STORE_SUPERVISOR' },
        name: { type: 'string', example: 'Store Supervisor' },
        description: { type: 'string', example: 'Manages POS checkout, returns, and shifts' },
        permissions: {
          type: 'array',
          items: { type: 'string' },
          example: ['dashboard:view', 'pos:sell', 'sales:view', 'sales:return', 'shifts:manage'],
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Role created.' })
  async create(@Body() body: Parameters<typeof createRole>[0]) {
    return createRole(body);
  }

  @Patch(':id')
  @RequirePermission('users:manage')
  @ApiOperation({ summary: 'Update a role name, description, or permissions' })
  @ApiParam({ name: 'id', description: 'Role ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        permissions: { type: 'array', items: { type: 'string' } },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Role updated.' })
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateRole>[1],
  ) {
    return updateRole(id, body);
  }

  @Delete(':id')
  @RequirePermission('users:manage')
  @ApiOperation({ summary: 'Delete a non-system role (must have no assigned users)' })
  @ApiParam({ name: 'id', description: 'Role ID' })
  @ApiResponse({ status: 200, schema: { example: { deleted: true } } })
  async remove(@Param('id') id: string) {
    return deleteRole(id);
  }
}
