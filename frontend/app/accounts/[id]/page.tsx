'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatDateTime, formatTaka } from '@/lib/format';
import { PageHeader, StatusBadge } from '@/components/ui';
import type { AccountJournalLine, AccountType } from '@/lib/types';

type JournalPayload = {
  account: {
    id: string;
    code: string;
    name: string;
    type: AccountType;
    active: boolean;
    isSystem: boolean;
    isPaymentAccount: boolean;
  };
  entries: AccountJournalLine[];
  totalDebitMinor: number;
  totalCreditMinor: number;
  closingBalanceMinor: number;
  pagination: {
    total: number;
    page: number;
    limit: number;
    pageCount: number;
  };
};

export default function AccountJournalPage() {
  const params = useParams<{ id: string }>();
  const accountId = params.id;
  const [data, setData] = useState<JournalPayload | null>(null);
  const [page, setPage] = useState<number | undefined>(undefined);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const qs = page ? `?page=${page}` : '';
      const result = await posFetch<JournalPayload>(`accounts/${accountId}/journal${qs}`);
      setData(result);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load account ledger.');
    }
  }, [accountId, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const debitNormal =
    data?.account.type === 'ASSET' || data?.account.type === 'EXPENSE';

  return (
    <div>
      <div className="mb-3">
        <Link
          href="/accounts"
          className="inline-flex items-center gap-1 text-xs font-medium text-fg-3 hover:text-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Chart of Accounts
        </Link>
      </div>

      <PageHeader
        eyebrow={data ? `Account ${data.account.code} · ${data.account.type}` : 'Account Ledger'}
        title={data ? `${data.account.code} — ${data.account.name}` : 'Loading Account…'}
        subtitle={
          data
            ? `Normal balance side: ${debitNormal ? 'Debit (Debits − Credits)' : 'Credit (Credits − Debits)'}`
            : undefined
        }
        actions={data ? <StatusBadge status={data.account.type} /> : null}
      />

      {error ? (
        <div className="rounded-md border border-danger/30 bg-danger-wash p-4 text-xs text-danger">
          {error}
        </div>
      ) : null}

      {data ? (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="panel p-4">
              <div className="label">Total Debits</div>
              <div className="mono-num text-xl font-semibold">
                {formatTaka(data.totalDebitMinor)}
              </div>
            </div>
            <div className="panel p-4">
              <div className="label">Total Credits</div>
              <div className="mono-num text-xl font-semibold">
                {formatTaka(data.totalCreditMinor)}
              </div>
            </div>
            <div className="panel border-accent/30 bg-accent-wash/50 p-4">
              <div className="label text-accent">Closing Balance</div>
              <div className="mono-num text-xl font-bold text-accent">
                {formatTaka(data.closingBalanceMinor)}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Source</th>
                    <th>Description</th>
                    <th className="text-right">Debit</th>
                    <th className="text-right">Credit</th>
                    <th className="text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {data.entries.map((line) => (
                    <tr key={line.id}>
                      <td className="text-xs text-fg-3">{formatDateTime(line.date)}</td>
                      <td>
                        <span className="badge">{line.sourceType.replace(/_/g, ' ')}</span>
                      </td>
                      <td className="text-xs font-medium">{line.description}</td>
                      <td className="mono-num text-right">
                        {line.debitMinor > 0 ? formatTaka(line.debitMinor) : '—'}
                      </td>
                      <td className="mono-num text-right">
                        {line.creditMinor > 0 ? formatTaka(line.creditMinor) : '—'}
                      </td>
                      <td className="mono-num text-right font-semibold">
                        {formatTaka(line.balanceMinor)}
                      </td>
                    </tr>
                  ))}
                  {data.entries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-xs text-fg-3">
                        No journal postings yet for this account.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            {data.pagination.pageCount > 1 ? (
              <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-xs text-fg-3">
                <span>
                  Page {data.pagination.page} of {data.pagination.pageCount} ({data.pagination.total} lines)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={data.pagination.page <= 1}
                    onClick={() => setPage(data.pagination.page - 1)}
                    className="btn py-1"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={data.pagination.page >= data.pagination.pageCount}
                    onClick={() => setPage(data.pagination.page + 1)}
                    className="btn py-1"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
