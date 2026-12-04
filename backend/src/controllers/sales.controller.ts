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
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RequireAnyPermission, RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import {
  collectSaleDuePayment,
  createPosSale,
  createSaleReturn,
  getSaleById,
  listSales,
} from '../domain/pos-service';

const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'CARD', 'MOBILE_WALLET', 'OTHER'] as const;

@ApiTags('Sales')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('sales')
export class SalesController {
  @Get()
  @RequireAnyPermission(['sales:view', 'sales:return', 'pos:sell'])
  @ApiOperation({ summary: 'List recent POS sales receipts' })
  @ApiQuery({ name: 'search', required: false, description: 'Search by receipt number or customer' })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['ALL', 'PAID', 'PARTIALLY_PAID', 'DUE', 'REFUNDED', 'PARTIALLY_REFUNDED'],
  })
  @ApiQuery({ name: 'customerId', required: false, description: 'Filter by customer ID' })
  @ApiResponse({ status: 200, description: 'Array of sales.' })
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
  @ApiOperation({
    summary: 'Complete a POS checkout sale',
    description: 'Deducts inventory, awards/redeems loyalty points, and posts double-entry revenue/COGS/tax journals.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['items', 'payments'],
      properties: {
        customerId: { type: 'string', nullable: true },
        orderDiscountMinor: { type: 'integer', example: 0 },
        redeemPoints: { type: 'integer', example: 0 },
        taxRate: { type: 'number', example: 5 },
        notes: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['productId', 'quantity'],
            properties: {
              productId: { type: 'string' },
              quantity: { type: 'integer', minimum: 1, example: 2 },
              unitPriceMinor: { type: 'integer' },
              lineDiscountMinor: { type: 'integer', example: 0 },
            },
          },
        },
        payments: {
          type: 'array',
          items: {
            type: 'object',
            required: ['method', 'amountMinor'],
            properties: {
              method: { type: 'string', enum: [...PAYMENT_METHODS], example: 'CASH' },
              paymentAccountId: { type: 'string', example: 'account_1000' },
              amountMinor: { type: 'integer', example: 5000 },
              tenderedMinor: { type: 'integer', example: 5000 },
              reference: { type: 'string' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Sale created and receipt returned.' })
  async create(@Body() body: Parameters<typeof createPosSale>[0]) {
    return createPosSale(body);
  }

  @Get(':id')
  @RequireAnyPermission(['sales:view', 'sales:return', 'pos:sell'])
  @ApiOperation({ summary: 'Get a single sale receipt by ID' })
  @ApiParam({ name: 'id', description: 'Sale ID' })
  @ApiResponse({ status: 200, description: 'Sale receipt details.' })
  @ApiResponse({ status: 404, description: 'Sale receipt not found.' })
  async findOne(@Param('id') id: string) {
    return getSaleById(id);
  }

  @Post(':id/pay')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('sales:return')
  @ApiOperation({ summary: 'Collect a due payment against a credit/partially paid sale' })
  @ApiParam({ name: 'id', description: 'Sale ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['amountMinor', 'method'],
      properties: {
        amountMinor: { type: 'integer', example: 2500 },
        method: { type: 'string', enum: [...PAYMENT_METHODS], example: 'CASH' },
        paymentAccountId: { type: 'string', example: 'account_1000' },
        reference: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Updated sale with collected payment.' })
  async collectDue(
    @Param('id') id: string,
    @Body() body: Parameters<typeof collectSaleDuePayment>[1],
  ) {
    return collectSaleDuePayment(id, body);
  }

  @Post(':id/return')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('sales:return')
  @ApiOperation({ summary: 'Process a full or partial sale return and refund' })
  @ApiParam({ name: 'id', description: 'Sale ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['items', 'refundMethod'],
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['saleItemId', 'quantity'],
            properties: {
              saleItemId: { type: 'string' },
              quantity: { type: 'integer', minimum: 1, example: 1 },
            },
          },
        },
        refundMethod: {
          type: 'string',
          enum: [...PAYMENT_METHODS, 'AR_CREDIT'],
          example: 'CASH',
        },
        refundAccountId: { type: 'string', example: 'account_1000' },
        reason: { type: 'string', example: 'Customer returned unopened item' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Updated sale after return.' })
  async returnSale(
    @Param('id') id: string,
    @Body() body: Parameters<typeof createSaleReturn>[1],
  ) {
    return createSaleReturn(id, body);
  }
}
