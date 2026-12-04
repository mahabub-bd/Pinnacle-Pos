import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { adjustCustomerPoints, getCustomerPointsDetail } from '../domain/loyalty-service';
import { createCustomer, listCustomers } from '../domain/pos-service';
import type { UserAccount } from '../domain/types';

@Controller('customers')
export class CustomersController {
  @Get()
  @RequireAnyPermission(['customers:manage', 'pos:sell', 'sales:view'])
  async list(@Query('search') search?: string) {
    return listCustomers(search ?? undefined);
  }

  @Post()
  @RequireAnyPermission(['customers:manage', 'pos:sell'])
  async create(@Body() body: Parameters<typeof createCustomer>[0]) {
    return createCustomer(body);
  }

  @Get(':id/points')
  @RequireAnyPermission(['customers:manage', 'pos:sell', 'sales:view'])
  async points(@Param('id') id: string) {
    return getCustomerPointsDetail(id);
  }

  @Post(':id/points')
  @RequirePermission('customers:manage')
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
