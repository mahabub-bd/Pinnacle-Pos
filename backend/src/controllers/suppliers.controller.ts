import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import { createSupplier, listSuppliers } from '../domain/pos-service';

@ApiTags('Suppliers')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('suppliers')
export class SuppliersController {
  @Get()
  @RequirePermission('purchases:manage')
  @ApiOperation({ summary: 'List suppliers with purchase and payable totals' })
  @ApiResponse({ status: 200, description: 'Array of suppliers.' })
  async list() {
    return listSuppliers();
  }

  @Post()
  @RequirePermission('purchases:manage')
  @ApiOperation({ summary: 'Create a new supplier' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', example: 'Metro Wholesale Distributors' },
        contactName: { type: 'string', example: 'Karim Uddin' },
        phone: { type: 'string', example: '+8801811000000' },
        email: { type: 'string', example: 'sales@metrowholesale.com' },
        address: { type: 'string', example: 'Tejgaon, Dhaka' },
        notes: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Supplier created.' })
  async create(@Body() body: Parameters<typeof createSupplier>[0]) {
    return createSupplier(body);
  }
}
