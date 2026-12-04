import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import { createPurchase, listPurchases, payPurchaseDue } from '../domain/pos-service';

@ApiTags('Purchases')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('purchases')
export class PurchasesController {
  @Get()
  @RequirePermission('purchases:manage')
  @ApiOperation({ summary: 'List recent supplier purchases' })
  @ApiResponse({ status: 200, description: 'Array of purchases.' })
  async list() {
    return listPurchases();
  }

  @Post()
  @RequirePermission('purchases:manage')
  @ApiOperation({
    summary: 'Record a supplier purchase',
    description: 'Increases product stock, updates weighted/cost pricing, and posts Inventory & Accounts Payable journals.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['paidMinor', 'items'],
      properties: {
        supplierId: { type: 'string', nullable: true },
        paidMinor: { type: 'integer', minimum: 0, example: 150000 },
        paymentAccountId: { type: 'string', example: 'account_1000' },
        notes: { type: 'string' },
        purchasedAt: { type: 'string', format: 'date-time' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['productId', 'quantity', 'unitCostMinor'],
            properties: {
              productId: { type: 'string' },
              quantity: { type: 'integer', minimum: 1, example: 100 },
              unitCostMinor: { type: 'integer', example: 1500 },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Purchase created.' })
  async create(@Body() body: Parameters<typeof createPurchase>[0]) {
    return createPurchase(body);
  }

  @Post(':id/pay')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('purchases:manage')
  @ApiOperation({ summary: 'Pay remaining supplier balance on a purchase' })
  @ApiParam({ name: 'id', description: 'Purchase ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['amountMinor', 'paymentAccountId'],
      properties: {
        amountMinor: { type: 'integer', example: 50000 },
        paymentAccountId: { type: 'string', example: 'account_1010' },
        reference: { type: 'string', example: 'TXN-8821' },
        note: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Updated purchase after payment.' })
  async pay(
    @Param('id') id: string,
    @Body() body: Parameters<typeof payPurchaseDue>[1],
  ) {
    return payPurchaseDue(id, body);
  }
}
