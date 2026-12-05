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
import { AuditEvent } from '../common/audit.decorator';
import { RequirePermission } from '../common/auth.guard';
import { formatAuditMinor } from '../domain/audit-service';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import { createPurchase, getPurchaseById, listPurchases, payPurchaseDue } from '../domain/pos-service';
import type { Purchase } from '../domain/types';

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
  @AuditEvent({
    action: 'PURCHASE_CREATE',
    module: 'PURCHASES',
    entityType: 'Purchase',
    getEntityId: ({ response }) => (response as Purchase | undefined)?.id ?? null,
    getEntityLabel: ({ response }) => (response as Purchase | undefined)?.referenceNo ?? null,
    getSummary: ({ response }) => {
      const p = response as Purchase | undefined;
      if (!p) return 'Recorded supplier purchase';
      return `Recorded purchase ${p.referenceNo} from ${p.supplierName} (${formatAuditMinor(p.totalMinor)}, ${p.status})`;
    },
  })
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

  @Get(':id')
  @RequirePermission('purchases:manage')
  @ApiOperation({ summary: 'Get a single purchase order by ID with items and payment history' })
  @ApiParam({ name: 'id', description: 'Purchase ID' })
  @ApiResponse({ status: 200, description: 'Purchase order details.' })
  @ApiResponse({ status: 404, description: 'Purchase order not found.' })
  async findOne(@Param('id') id: string) {
    return getPurchaseById(id);
  }

  @Post(':id/pay')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('purchases:manage')
  @AuditEvent({
    action: 'PURCHASE_PAYMENT',
    module: 'PURCHASES',
    entityType: 'Purchase',
    getEntityId: ({ params, response }) => (response as Purchase | undefined)?.id ?? params.id ?? null,
    getEntityLabel: ({ response }) => (response as Purchase | undefined)?.referenceNo ?? null,
    getSummary: ({ body, params, response }) => {
      const p = response as Purchase | undefined;
      const amt = formatAuditMinor(Number(body.amountMinor ?? 0));
      return p
        ? `Paid ${amt} toward purchase ${p.referenceNo} (due remaining: ${formatAuditMinor(p.dueMinor)})`
        : `Paid ${amt} toward purchase ${params.id}`;
    },
  })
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
