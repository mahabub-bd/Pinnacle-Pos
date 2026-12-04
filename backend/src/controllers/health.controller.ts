import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { getPool } from '../domain/db';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ summary: 'Check API and database health' })
  @ApiResponse({
    status: 200,
    description: 'Backend and PostgreSQL database are healthy.',
    schema: {
      example: {
        status: 'ok',
        database: 'connected',
        timestamp: '2026-12-04T06:00:00.000Z',
      },
    },
  })
  @ApiResponse({ status: 503, description: 'Database is unreachable.' })
  async check(@Res() res: Response) {
    try {
      await getPool().query('SELECT 1');
      res.status(HttpStatus.OK).json({
        status: 'ok',
        database: 'connected',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        status: 'error',
        database: 'disconnected',
        message: err instanceof Error ? err.message : 'Database unreachable',
      });
    }
  }
}
