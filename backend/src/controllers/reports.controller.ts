import { Controller, Get, Query } from '@nestjs/common';
import { RequirePermission } from '../common/auth.guard';
import { getComprehensiveReport } from '../domain/report-service';

@Controller('reports')
export class ReportsController {
  @Get()
  @RequirePermission('reports:view')
  async getReport(@Query('from') from?: string, @Query('to') to?: string) {
    return getComprehensiveReport({
      from: from ?? undefined,
      to: to ?? undefined,
    });
  }
}
