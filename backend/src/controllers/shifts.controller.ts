import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AuditEvent } from '../common/audit.decorator';
import { RequireAuth, RequirePermission } from '../common/auth.guard';
import { formatAuditMinor } from '../domain/audit-service';
import { SESSION_COOKIE_NAME } from '../domain/auth';
import type { RegisterShift } from '../domain/types';
import {
  closeRegisterShift,
  getActiveShift,
  listShifts,
  openRegisterShift,
} from '../domain/pos-service';

@ApiTags('Shifts')
@ApiCookieAuth(SESSION_COOKIE_NAME)
@Controller('shifts')
export class ShiftsController {
  @Get()
  @RequireAuth()
  @ApiOperation({ summary: 'Get active register shift and recent shift history' })
  @ApiResponse({ status: 200, description: 'Returns `{ activeShift, shifts }`.' })
  async list() {
    const [activeShift, shifts] = await Promise.all([getActiveShift(), listShifts()]);
    return { activeShift, shifts };
  }

  @Post()
  @RequirePermission('shifts:manage')
  @AuditEvent({
    action: 'SHIFT_OPEN',
    module: 'SHIFTS',
    entityType: 'RegisterShift',
    getEntityId: ({ response }) => (response as RegisterShift | undefined)?.id ?? null,
    getEntityLabel: ({ response }) => (response as RegisterShift | undefined)?.shiftNo ?? null,
    getSummary: ({ body, response }) => {
      const shift = response as RegisterShift | undefined;
      const opening = formatAuditMinor(shift?.openingFloatMinor ?? Number(body.openingFloatMinor ?? 0));
      return shift
        ? `Opened shift ${shift.shiftNo} for ${shift.cashierName} with float ${opening}`
        : `Opened register shift (${opening})`;
    },
  })
  @ApiOperation({ summary: 'Open a new cash register shift' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['cashierName', 'openingFloatMinor'],
      properties: {
        cashierName: { type: 'string', example: 'Rafiq Hasan' },
        openingFloatMinor: { type: 'integer', minimum: 0, example: 500000 },
        notes: { type: 'string', example: 'Morning register float' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Register shift opened.' })
  @ApiResponse({ status: 409, description: 'A register shift is already open.' })
  async open(@Body() body: Parameters<typeof openRegisterShift>[0]) {
    return openRegisterShift(body);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('shifts:manage')
  @AuditEvent({
    action: 'SHIFT_CLOSE',
    module: 'SHIFTS',
    entityType: 'RegisterShift',
    getEntityId: ({ params, response }) => (response as RegisterShift | undefined)?.id ?? params.id ?? null,
    getEntityLabel: ({ response }) => (response as RegisterShift | undefined)?.shiftNo ?? null,
    getSummary: ({ params, response }) => {
      const shift = response as RegisterShift | undefined;
      if (!shift) return `Closed register shift ${params.id}`;
      return `Closed shift ${shift.shiftNo} (counted ${formatAuditMinor(shift.countedCashMinor ?? 0)}, variance ${formatAuditMinor(shift.varianceMinor ?? 0)})`;
    },
  })
  @ApiOperation({ summary: 'Close an open register shift and record cash count variance' })
  @ApiParam({ name: 'id', description: 'Register shift ID' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['countedCashMinor'],
      properties: {
        countedCashMinor: { type: 'integer', minimum: 0, example: 1250000 },
        notes: { type: 'string', example: 'End of day count' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Register shift closed with variance calculated.' })
  async close(
    @Param('id') id: string,
    @Body() body: Parameters<typeof closeRegisterShift>[1],
  ) {
    return closeRegisterShift(id, body);
  }
}
