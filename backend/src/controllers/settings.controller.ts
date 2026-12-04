import { Body, Controller, Get, Patch } from '@nestjs/common';
import { RequireAuth, RequirePermission } from '../common/auth.guard';
import { getStoreSettings, updateStoreSettings } from '../domain/pos-service';

@Controller('settings')
export class SettingsController {
  @Get()
  @RequireAuth()
  async get() {
    return getStoreSettings();
  }

  @Patch()
  @RequirePermission('settings:manage')
  async update(@Body() body: Record<string, unknown>) {
    return updateStoreSettings(body);
  }
}
