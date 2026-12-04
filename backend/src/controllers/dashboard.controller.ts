import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import { getDashboardSummary } from '../domain/pos-service';

@ApiTags('Dashboard')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('dashboard')
export class DashboardController {
  @Get()
  @RequirePermission('dashboard:view')
  @ApiOperation({
    summary: 'Get executive dashboard KPIs and 14-day sales summary',
    description: 'Requires `dashboard:view` permission.',
  })
  @ApiResponse({ status: 200, description: 'Dashboard summary payload.' })
  async getSummary() {
    return getDashboardSummary();
  }
}
