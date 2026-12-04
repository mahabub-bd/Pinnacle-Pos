import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RequireAuth, RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import { getStoreSettings, updateStoreSettings } from '../domain/pos-service';

@ApiTags('Settings')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('settings')
export class SettingsController {
  @Get()
  @RequireAuth()
  @ApiOperation({ summary: 'Get store settings (branding, invoice prefix, tax, loyalty rules)' })
  @ApiResponse({ status: 200, description: 'Store settings object.' })
  async get() {
    return getStoreSettings();
  }

  @Patch()
  @RequirePermission('settings:manage')
  @ApiOperation({ summary: 'Update store settings' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        storeName: { type: 'string', example: 'Pinnacle Mart' },
        tagline: { type: 'string', example: 'Fresh & Everyday Essentials' },
        phone: { type: 'string', example: '+8801700000000' },
        email: { type: 'string', example: 'hello@pinnaclemart.app' },
        website: { type: 'string', example: 'https://pos.pinnaclemart.app' },
        address: { type: 'string', example: 'Dhaka, Bangladesh' },
        vatBin: { type: 'string' },
        currencyCode: { type: 'string', example: 'BDT' },
        currencySymbol: { type: 'string', example: '৳' },
        defaultTaxRate: { type: 'number', example: 5 },
        invoicePrefix: { type: 'string', example: 'POS' },
        receiptFooter: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Updated store settings.' })
  async update(@Body() body: Record<string, unknown>) {
    return updateStoreSettings(body);
  }
}
