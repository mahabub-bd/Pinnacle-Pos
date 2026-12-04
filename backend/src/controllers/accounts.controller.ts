import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  RequireAnyPermission,
  RequireAuth,
  RequirePermission,
} from '../common/auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import {
  createChartAccount,
  createFundsTransfer,
  createManualJournal,
  createOpeningBalance,
  getAccountJournal,
  listAllChartAccounts,
  listChartAccountsPaginated,
  updateChartAccount,
} from '../domain/accounting';
import { assertAnyPermission } from '../domain/auth';
import type { UserAccount } from '../domain/types';

@Controller('accounts')
export class AccountsController {
  @Get()
  @RequireAuth()
  async list(
    @CurrentUser() user: UserAccount,
    @Query('page') pageParam?: string,
    @Query('search') search?: string,
    @Query('type') type?: string,
  ) {
    if (pageParam === undefined) {
      assertAnyPermission(user, [
        'accounts:view',
        'accounts:manage',
        'pos:sell',
        'sales:view',
        'sales:return',
        'purchases:manage',
        'expenses:manage',
      ]);
      return listAllChartAccounts();
    }

    assertAnyPermission(user, ['accounts:view', 'accounts:manage']);
    return listChartAccountsPaginated({
      search: search ?? undefined,
      type: type ?? undefined,
      page: Number(pageParam) || 1,
    });
  }

  @Post()
  @RequirePermission('accounts:manage')
  async create(@Body() body: Parameters<typeof createChartAccount>[0]) {
    return createChartAccount(body);
  }

  @Post('transfers')
  @RequirePermission('accounts:manage')
  async transfer(@Body() body: Parameters<typeof createFundsTransfer>[0]) {
    return createFundsTransfer(body);
  }

  @Post('opening-balances')
  @RequirePermission('accounts:manage')
  async openingBalance(@Body() body: Parameters<typeof createOpeningBalance>[0]) {
    return createOpeningBalance(body);
  }

  @Post('journals')
  @RequirePermission('accounts:manage')
  async manualJournal(@Body() body: Parameters<typeof createManualJournal>[0]) {
    return createManualJournal(body);
  }

  @Get(':id/journal')
  @RequireAnyPermission(['accounts:view', 'accounts:manage'])
  async journal(@Param('id') id: string, @Query('page') page?: string) {
    return getAccountJournal(id, page ? Number(page) : undefined);
  }

  @Patch(':id')
  @RequirePermission('accounts:manage')
  async update(
    @Param('id') id: string,
    @Body() body: Parameters<typeof updateChartAccount>[1],
  ) {
    return updateChartAccount(id, body);
  }
}
