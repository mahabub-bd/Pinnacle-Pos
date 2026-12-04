import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { RequirePermission } from '../common/auth.guard';
import { createPurchase, listPurchases, payPurchaseDue } from '../domain/pos-service';

@Controller('purchases')
export class PurchasesController {
  @Get()
  @RequirePermission('purchases:manage')
  async list() {
    return listPurchases();
  }

  @Post()
  @RequirePermission('purchases:manage')
  async create(@Body() body: Parameters<typeof createPurchase>[0]) {
    return createPurchase(body);
  }

  @Post(':id/pay')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('purchases:manage')
  async pay(
    @Param('id') id: string,
    @Body() body: Parameters<typeof payPurchaseDue>[1],
  ) {
    return payPurchaseDue(id, body);
  }
}
