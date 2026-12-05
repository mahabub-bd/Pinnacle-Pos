import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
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
import { adjustCustomerPoints, getCustomerPointsDetail } from '../domain/loyalty-service';
import { createCustomer, listCustomers } from '../domain/pos-service';
import type { Customer, UserAccount } from '../domain/types';

@ApiTags('Customers')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('customers')
export class CustomersController {
  @Get()
  @RequireAnyPermission(['customers:manage', 'pos:sell', 'sales:view'])
  @ApiOperation({ summary: 'List customers with optional search' })
  @ApiQuery({ name: 'search', required: false, description: 'Search by name, phone, or email' })
  @ApiResponse({ status: 200, description: 'Array of customers with purchase and due totals.' })
  async list(@Query('search') search?: string) {
    return listCustomers(search ?? undefined);
  }

  @Post()
  @RequireAnyPermission(['customers:manage', 'pos:sell'])
  @AuditEvent({
    action: 'CUSTOMER_CREATE',
    module: 'CUSTOMERS',
    entityType: 'Customer',
    getEntityId: ({ response }) => (response as Customer | undefined)?.id ?? null,
    getEntityLabel: ({ response, body }) =>
      (response as Customer | undefined)?.name ?? (typeof body.name === 'string' ? body.name : null),
    getSummary: ({ response, body }) => {
      const c = response as Customer | undefined;
      return c ? `Created customer "${c.name}"` : `Created customer "${String(body.name ?? '')}"`;
    },
  })
  @ApiOperation({ summary: 'Create a new customer' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', example: 'Amina Rahman' },
        phone: { type: 'string', example: '+8801711000000' },
        email: { type: 'string', example: 'amina@example.com' },
        address: { type: 'string', example: 'Dhanmondi, Dhaka' },
        notes: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Customer created.' })
  async create(@Body() body: Parameters<typeof createCustomer>[0]) {
    return createCustomer(body);
  }

  @Get(':id/points')
  @RequireAnyPermission(['customers:manage', 'pos:sell', 'sales:view'])
  @ApiOperation({ summary: 'Get customer loyalty points balance and transaction history' })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  @ApiResponse({ status: 200, description: 'Loyalty points summary and ledger.' })
  async points(@Param('id') id: string) {
    return getCustomerPointsDetail(id);
  }

  @Post(':id/points')
  @RequirePermission('customers:manage')
  @AuditEvent({
    action: 'LOYALTY_ADJUST',
    module: 'CUSTOMERS',
    entityType: 'Customer',
    getEntityId: ({ params }) => params.id ?? null,
    getEntityLabel: ({ response }) => {
      const res = response as { customer?: { name?: string } } | undefined;
      return res?.customer?.name ?? null;
    },
    getSummary: ({ body, params, response }) => {
      const res = response as { customer?: { name?: string; rewardPoints?: number } } | undefined;
      const delta = Number(body.pointsDelta ?? 0);
      const sign = delta > 0 ? `+${delta}` : String(delta);
      const name = res?.customer?.name ?? params.id;
      const bal = res?.customer?.rewardPoints;
      return `Adjusted loyalty points for ${name} by ${sign} pts${bal !== undefined ? ` (balance: ${bal} pts)` : ''}`;
    },
  })
  @ApiOperation({ summary: 'Manually adjust customer loyalty points' })
  @ApiParam({ name: 'id', description: 'Customer ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['pointsDelta', 'note'],
      properties: {
        pointsDelta: { type: 'integer', example: 50, description: 'Positive or negative integer delta' },
        note: { type: 'string', example: 'Promotional bonus points' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Updated loyalty points balance.' })
  async adjustPoints(
    @CurrentUser() actor: UserAccount,
    @Param('id') id: string,
    @Body() body: { pointsDelta: number; note: string },
  ) {
    return adjustCustomerPoints({
      customerId: id,
      pointsDelta: body.pointsDelta,
      note: body.note,
      actorName: actor.fullName,
    });
  }
}
