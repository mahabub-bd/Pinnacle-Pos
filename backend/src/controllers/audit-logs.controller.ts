import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { RequirePermission } from '../common/auth.guard';
import {
  exportAuditLogsCsv,
  getAuditLogById,
  listAuditLogs,
} from '../domain/audit-service';
import { SESSION_COOKIE_NAME } from '../domain/auth';

@ApiTags('Audit Logs')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('audit-logs')
export class AuditLogsController {
  @Get()
  @RequirePermission('audit:view')
  @ApiOperation({ summary: 'List paginated audit logs with filters, KPIs, and filter facets' })
  @ApiQuery({ name: 'search', required: false, description: 'Search summary, actor, entity, IP, or path' })
  @ApiQuery({ name: 'module', required: false, description: 'Filter by module (or ALL)' })
  @ApiQuery({ name: 'action', required: false, description: 'Filter by action (or ALL)' })
  @ApiQuery({ name: 'actorId', required: false, description: 'Filter by actor user ID (or ALL)' })
  @ApiQuery({ name: 'status', required: false, enum: ['ALL', 'SUCCESS', 'FAILURE'] })
  @ApiQuery({ name: 'from', required: false, description: 'Start date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'to', required: false, description: 'End date (YYYY-MM-DD)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Paginated audit logs, summary KPIs, and facets.' })
  async list(
    @Query('search') search?: string,
    @Query('module') module?: string,
    @Query('action') action?: string,
    @Query('actorId') actorId?: string,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return listAuditLogs({
      search: search ?? undefined,
      module: module ?? undefined,
      action: action ?? undefined,
      actorId: actorId ?? undefined,
      status: status ?? undefined,
      from: from ?? undefined,
      to: to ?? undefined,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get('export')
  @RequirePermission('audit:view')
  @ApiOperation({ summary: 'Export matching audit logs as CSV (up to 5,000 rows)' })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'module', required: false })
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'actorId', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ['ALL', 'SUCCESS', 'FAILURE'] })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiResponse({ status: 200, description: 'CSV file stream.' })
  async exportCsv(
    @Res() res: Response,
    @Query('search') search?: string,
    @Query('module') module?: string,
    @Query('action') action?: string,
    @Query('actorId') actorId?: string,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const csv = await exportAuditLogsCsv({
      search: search ?? undefined,
      module: module ?? undefined,
      action: action ?? undefined,
      actorId: actorId ?? undefined,
      status: status ?? undefined,
      from: from ?? undefined,
      to: to ?? undefined,
    });

    const today = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${today}.csv"`);
    res.status(200).send(csv);
  }

  @Get(':id')
  @RequirePermission('audit:view')
  @ApiOperation({ summary: 'Get full details of a single audit log entry' })
  @ApiParam({ name: 'id', description: 'Audit log ID' })
  @ApiResponse({ status: 200, description: 'Audit log entry.' })
  @ApiResponse({ status: 404, description: 'Audit log entry not found.' })
  async findOne(@Param('id') id: string) {
    return getAuditLogById(id);
  }
}
