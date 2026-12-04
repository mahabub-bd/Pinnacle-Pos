import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import {
  collectSaleDuePayment,
  createPosSale,
  createSaleReturn,
  getSaleById,
  listSales,
} from '../domain/pos-service';

@Controller('sales')
export class SalesController {
  @Get()
  @RequireAnyPermission(['sales:view', 'sales:return', 'pos:sell'])
  async list(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
  ) {
    return listSales({
      search: search ?? undefined,
      status: status ?? undefined,
      customerId: customerId ?? undefined,
    });
  }

  @Post()
  @RequirePermission('pos:sell')
  async create(@Body() body: Parameters<typeof createPosSale>[0]) {
    return createPosSale(body);
  }

  @Get(':id')
  @RequireAnyPermission(['sales:view', 'sales:return', 'pos:sell'])
  async findOne(@Param('id') id: string) {
    return getSaleById(id);
  }

  @Post(':id/pay')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('sales:return')
  async collectDue(
    @Param('id') id: string,
    @Body() body: Parameters<typeof collectSaleDuePayment>[1],
  ) {
    return collectSaleDuePayment(id, body);
  }

  @Post(':id/return')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('sales:return')
  async returnSale(
    @Param('id') id: string,
    @Body() body: Parameters<typeof createSaleReturn>[1],
  ) {
    return createSaleReturn(id, body);
  }
}
