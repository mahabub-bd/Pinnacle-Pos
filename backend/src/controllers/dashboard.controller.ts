import { Controller, Get } from '@nestjs/common';
import { RequirePermission } from '../common/auth.guard';
import { getDashboardSummary } from '../domain/pos-service';

@Controller('dashboard')
export class DashboardController {
  @Get()
  @RequirePermission('dashboard:view')
  async getSummary() {
    return getDashboardSummary();
  }
}
