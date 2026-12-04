import { Body, Controller, Get, Post } from '@nestjs/common';
import { RequirePermission } from '../common/auth.guard';
import { createSupplier, listSuppliers } from '../domain/pos-service';

@Controller('suppliers')
export class SuppliersController {
  @Get()
  @RequirePermission('purchases:manage')
  async list() {
    return listSuppliers();
  }

  @Post()
  @RequirePermission('purchases:manage')
  async create(@Body() body: Parameters<typeof createSupplier>[0]) {
    return createSupplier(body);
  }
}
