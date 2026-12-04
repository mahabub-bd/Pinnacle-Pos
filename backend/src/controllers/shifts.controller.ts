import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { RequireAuth, RequirePermission } from '../common/auth.guard';
import {
  closeRegisterShift,
  getActiveShift,
  listShifts,
  openRegisterShift,
} from '../domain/pos-service';

@Controller('shifts')
export class ShiftsController {
  @Get()
  @RequireAuth()
  async list() {
    const [activeShift, shifts] = await Promise.all([getActiveShift(), listShifts()]);
    return { activeShift, shifts };
  }

  @Post()
  @RequirePermission('shifts:manage')
  async open(@Body() body: Parameters<typeof openRegisterShift>[0]) {
    return openRegisterShift(body);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('shifts:manage')
  async close(
    @Param('id') id: string,
    @Body() body: Parameters<typeof closeRegisterShift>[1],
  ) {
    return closeRegisterShift(id, body);
  }
}
