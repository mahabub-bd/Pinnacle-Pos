import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../common/auth.guard';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import { getComprehensiveReport } from '../domain/report-service';

@ApiTags('Reports')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('reports')
export class ReportsController {
  @Get()
  @RequirePermission('reports:view')
  @ApiOperation({
    summary: 'Get comprehensive POS & financial report',
    description: 'Returns sales, profit & loss, trial balance, balance sheet, top products, and payment breakdowns.',
  })
  @ApiQuery({ name: 'from', required: false, description: 'Start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'to', required: false, description: 'End date (YYYY-MM-DD)' })
  @ApiResponse({ status: 200, description: 'Comprehensive report payload.' })
  async getReport(@Query('from') from?: string, @Query('to') to?: string) {
    return getComprehensiveReport({
      from: from ?? undefined,
      to: to ?? undefined,
    });
  }
}
