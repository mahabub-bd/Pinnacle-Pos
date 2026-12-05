'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import { apiUrl, posFetch } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { Modal, PageHeader, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import type { AuditLogEntry, AuditLogsPageData } from '@/lib/types';

export default function AuditLogsPage() {
  const [data, setData] = useState<AuditLogsPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [actorFilter, setActorFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUCCESS' | 'FAILURE'>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Detail modal
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const { toast, show: showToast, clear } = useToast();

  // Debounce search input (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const filterParams = useMemo(() => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (moduleFilter !== 'ALL') params.set('module', moduleFilter);
    if (actionFilter !== 'ALL') params.set('action', actionFilter);
    if (actorFilter !== 'ALL') params.set('actorId', actorFilter);
    if (statusFilter !== 'ALL') params.set('status', statusFilter);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    return params;
  }, [search, moduleFilter, actionFilter, actorFilter, statusFilter, fromDate, toDate]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams(filterParams.toString());
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));
      const res = await posFetch<AuditLogsPageData>(`audit-logs?${params.toString()}`);
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load audit logs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [filterParams, page, pageSize, showToast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const hasActiveFilters = Boolean(
    searchInput ||
      moduleFilter !== 'ALL' ||
      actionFilter !== 'ALL' ||
      actorFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      fromDate ||
      toDate,
  );

  function clearFilters() {
    setSearchInput('');
    setSearch('');
    setModuleFilter('ALL');
    setActionFilter('ALL');
    setActorFilter('ALL');
    setStatusFilter('ALL');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const qs = filterParams.toString();
      const url = apiUrl(qs ? `audit-logs/export?${qs}` : 'audit-logs/export');
      const res = await fetch(url, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        const errText = await res.text();
        let message = `Export failed (${res.status})`;
        try {
          const parsed = JSON.parse(errText) as { message?: string };
          if (parsed?.message) message = parsed.message;
        } catch {
          if (errText) message = errText;
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      showToast('Audit log CSV exported.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not export CSV.', 'error');
    } finally {
      setExporting(false);
    }
  }

  async function handleCopyJson() {
    if (!selected?.metadata) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(selected.metadata, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      showToast('Unable to copy metadata JSON to clipboard.', 'error');
    }
  }

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const currentPage = data?.page ?? page;
  const rangeStart = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(total, currentPage * pageSize);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Security & Compliance"
        title="System Audit Logs"
        subtitle="Immutable, append-only activity trail across authentication, POS checkout, inventory, ledger, and administration."
        actions={
          <>
            <button
              type="button"
              onClick={() => void loadLogs()}
              disabled={loading}
              className="btn"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              disabled={exporting}
              className="btn-primary"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          </>
        }
      />

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-4">
          <div className="flex items-center justify-between text-fg-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.11em]">
              Total Logged Events
            </span>
            <Activity className="h-4 w-4 text-accent" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-fg">
            {(data?.summary.totalEvents ?? 0).toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-fg-3">All recorded mutations &amp; logins</div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between text-fg-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.11em]">
              Today&apos;s Events
            </span>
            <CalendarClock className="h-4 w-4 text-ok" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-fg">
            {(data?.summary.todayEvents ?? 0).toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-fg-3">Activity since start of today</div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between text-fg-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.11em]">
              Failed Attempts
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${
                (data?.summary.failedEvents ?? 0) > 0 ? 'text-danger' : 'text-fg-3'
              }`}
            />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold ${
              (data?.summary.failedEvents ?? 0) > 0 ? 'text-danger' : 'text-fg'
            }`}
          >
            {(data?.summary.failedEvents ?? 0).toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-fg-3">Failed logins or rejected actions</div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between text-fg-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.11em]">
              Active Actors
            </span>
            <Users className="h-4 w-4 text-accent" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-fg">
            {(data?.summary.uniqueActors ?? 0).toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-fg-3">Distinct staff &amp; system actors</div>
        </div>
      </div>

      {/* Filters Panel */}
      <div className="panel p-4">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label className="label">Search</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search summary, actor, entity, IP, or path…"
                className="input pl-8"
              />
            </div>
          </div>

          <div>
            <label className="label">Module</label>
            <select
              value={moduleFilter}
              onChange={(e) => {
                setModuleFilter(e.target.value);
                setPage(1);
              }}
              className="input"
            >
              <option value="ALL">All Modules</option>
              {(data?.facets.modules ?? []).map((mod) => (
                <option key={mod} value={mod}>
                  {mod}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Action</label>
            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="input"
            >
              <option value="ALL">All Actions</option>
              {(data?.facets.actions ?? []).map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Actor</label>
            <select
              value={actorFilter}
              onChange={(e) => {
                setActorFilter(e.target.value);
                setPage(1);
              }}
              className="input"
            >
              <option value="ALL">All Actors</option>
              {(data?.facets.actors ?? []).map((actor) =>
                actor.id ? (
                  <option key={actor.id} value={actor.id}>
                    {actor.name}
                    {actor.username ? ` (@${actor.username})` : ''}
                  </option>
                ) : null,
              )}
            </select>
          </div>

          <div>
            <label className="label">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | 'SUCCESS' | 'FAILURE');
                setPage(1);
              }}
              className="input"
            >
              <option value="ALL">All Statuses</option>
              <option value="SUCCESS">Success</option>
              <option value="FAILURE">Failure</option>
            </select>
          </div>

          <div>
            <label className="label">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="input"
            />
          </div>

          <div>
            <label className="label">To Date</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="input"
              />
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  title="Clear all filters"
                  className="btn shrink-0 px-2.5 py-2"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Audit Events Table */}
      <div className="panel overflow-hidden">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Activity Stream</h2>
            <p className="text-[11px] text-fg-3">
              Click any event row to inspect HTTP context and sanitized payload metadata.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-fg-3">
              {total.toLocaleString()} {total === 1 ? 'event' : 'events'}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Module</th>
                <th>Action</th>
                <th>Target</th>
                <th>Summary</th>
                <th>Status</th>
                <th className="text-right">Details</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-fg-3">
                    Loading audit trail…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-fg-3">
                    No audit log entries match the current filters.
                  </td>
                </tr>
              ) : (
                items.map((entry) => (
                  <tr
                    key={entry.id}
                    onClick={() => {
                      setCopiedJson(false);
                      setSelected(entry);
                    }}
                    className="cursor-pointer"
                  >
                    <td className="whitespace-nowrap font-mono text-xs text-fg-2">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td>
                      <div className="text-xs font-medium text-fg">{entry.actorName}</div>
                      <div className="flex items-center gap-1.5 text-[11px] text-fg-3">
                        {entry.actorUsername ? (
                          <span className="font-mono">@{entry.actorUsername}</span>
                        ) : null}
                        {entry.actorRole ? (
                          <span className="rounded bg-surface-2 px-1.5 py-0.2 font-mono text-[9px] uppercase text-fg-2">
                            {entry.actorRole}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <span className="badge">{entry.module}</span>
                    </td>
                    <td>
                      <span className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-fg">
                        {entry.action}
                      </span>
                    </td>
                    <td>
                      <div className="text-xs font-medium text-fg">{entry.entityType}</div>
                      {entry.entityLabel || entry.entityId ? (
                        <div className="max-w-[180px] truncate font-mono text-[11px] text-fg-3">
                          {entry.entityLabel ?? entry.entityId}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <div className="max-w-md text-xs text-fg">{entry.summary}</div>
                    </td>
                    <td>
                      <StatusBadge status={entry.status} />
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCopiedJson(false);
                          setSelected(entry);
                        }}
                        className="btn px-2 py-1"
                        title="Inspect event details"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-2/50 px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-fg-3">
            <span>
              Showing <strong className="text-fg">{rangeStart}</strong>–
              <strong className="text-fg">{rangeEnd}</strong> of{' '}
              <strong className="text-fg">{total.toLocaleString()}</strong>
            </span>
            <span className="text-line-strong">|</span>
            <label className="flex items-center gap-1.5">
              <span>Rows:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded border border-line-strong bg-surface px-2 py-1 text-xs text-fg"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1 || loading}
              className="btn"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <span className="font-mono text-xs text-fg-2">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages || loading}
              className="btn"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Event Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? selected.action : 'Audit Event'}
        subtitle={selected ? `${selected.module} · ${selected.id}` : undefined}
        maxWidth="max-w-2xl"
      >
        {selected ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-2 p-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-fg">{selected.summary}</div>
                <div className="font-mono text-[11px] text-fg-3">
                  {formatDateTime(selected.createdAt)}
                </div>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-line p-3 text-xs">
                <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-fg-3">
                  Actor
                </div>
                <div className="font-medium text-fg">{selected.actorName}</div>
                <div className="mt-0.5 font-mono text-[11px] text-fg-3">
                  {selected.actorUsername ? `@${selected.actorUsername}` : 'No username'}
                  {selected.actorRole ? ` · ${selected.actorRole}` : ''}
                </div>
                {selected.actorId ? (
                  <div className="mt-0.5 font-mono text-[10px] text-fg-3">
                    ID: {selected.actorId}
                  </div>
                ) : null}
              </div>

              <div className="rounded-md border border-line p-3 text-xs">
                <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-fg-3">
                  Target Entity
                </div>
                <div className="font-medium text-fg">
                  {selected.module} / {selected.entityType}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-fg-2">
                  {selected.entityLabel || '—'}
                </div>
                {selected.entityId ? (
                  <div className="mt-0.5 font-mono text-[10px] text-fg-3">
                    ID: {selected.entityId}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="rounded-md border border-line p-3 text-xs">
              <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-fg-3">
                Request Context
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <span className="text-fg-3">Endpoint: </span>
                  <span className="font-mono text-fg">
                    {selected.method || '—'} {selected.path || ''}
                  </span>
                </div>
                <div>
                  <span className="text-fg-3">IP Address: </span>
                  <span className="font-mono text-fg">{selected.ipAddress || '—'}</span>
                </div>
              </div>
              {selected.userAgent ? (
                <div className="mt-1.5 break-all font-mono text-[11px] text-fg-3">
                  UA: {selected.userAgent}
                </div>
              ) : null}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-fg-3">
                  Sanitized Metadata
                </span>
                {selected.metadata ? (
                  <button
                    type="button"
                    onClick={() => void handleCopyJson()}
                    className="btn px-2 py-1 text-[11px]"
                  >
                    {copiedJson ? (
                      <>
                        <Check className="h-3 w-3 text-ok" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy JSON
                      </>
                    )}
                  </button>
                ) : null}
              </div>
              {selected.metadata ? (
                <pre className="max-h-72 overflow-auto rounded-md border border-line bg-surface-2 p-3 font-mono text-[11px] text-fg">
                  {JSON.stringify(selected.metadata, null, 2)}
                </pre>
              ) : (
                <div className="rounded-md border border-line bg-surface-2 p-3 text-xs text-fg-3">
                  No additional payload metadata recorded for this event.
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
