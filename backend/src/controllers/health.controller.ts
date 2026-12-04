import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { getPool } from '../domain/db';

@Controller('health')
export class HealthController {
  @Get()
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
