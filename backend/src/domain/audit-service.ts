import type { AuditLog, Prisma } from '@prisma/client';
import { AppError, newId } from './db';
import { getPrisma } from './prisma';
import type {
  AuditLogActorFacet,
  AuditLogEntry,
  AuditLogsPageData,
  AuditStatus,
} from './types';

const REDACT_KEY_RE =
  /pass(word|phrase)?|secret|token|cookie|authorization|apikey|api_key|privatekey|hash/i;

const MAX_DEPTH = 5;
const MAX_STRING_LEN = 500;
const MAX_ARRAY_LEN = 30;
const MAX_OBJECT_KEYS = 40;

/**
 * Recursively sanitizes and truncates arbitrary payloads for audit metadata storage.
 * Sensitive keys (passwords, tokens, secrets, cookies) are replaced with '[REDACTED]'.
 */
export function sanitizeAuditValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return null;

  if (typeof value === 'string') {
    return value.length > MAX_STRING_LEN ? `${value.slice(0, MAX_STRING_LEN)}…` : value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'bigint') {
    const asNum = Number(value);
    return Number.isSafeInteger(asNum) ? asNum : value.toString();
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return '[BINARY]';
  }

  if (depth >= MAX_DEPTH) {
    return '[TRUNCATED]';
  }

  if (Array.isArray(value)) {
    const sliced = value.slice(0, MAX_ARRAY_LEN).map((item) => sanitizeAuditValue(item, depth + 1));
    if (value.length > MAX_ARRAY_LEN) {
      sliced.push(`…(+${value.length - MAX_ARRAY_LEN} more)`);
    }
    return sliced;
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    const out: Record<string, unknown> = {};
    let count = 0;
    for (const [k, v] of entries) {
      if (count >= MAX_OBJECT_KEYS) {
        out.__truncatedKeys = entries.length - MAX_OBJECT_KEYS;
        break;
      }
      if (v === undefined) continue;
      if (REDACT_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeAuditValue(v, depth + 1);
      }
      count++;
    }
    return out;
  }

  return String(value);
}

/**
 * Formats integer minor currency units (e.g. 488250 -> ৳4,882.50) for human-readable audit summaries.
 */
export function formatAuditMinor(minor: number | bigint | null | undefined): string {
  const numeric = typeof minor === 'bigint' ? Number(minor) : Number(minor ?? 0);
  if (!Number.isFinite(numeric)) return '৳0.00';
  const sign = numeric < 0 ? '-' : '';
  const absMajor = Math.abs(numeric) / 100;
  return `${sign}৳${absMajor.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function truncateText(input: string | null | undefined, maxLen: number): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

function mapAuditRow(row: AuditLog): AuditLogEntry {
  const status: AuditStatus = row.status === 'FAILURE' ? 'FAILURE' : 'SUCCESS';
  const metadata =
    row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : null;

  return {
    id: row.id,
    actorId: row.actorId,
    actorName: row.actorName,
    actorUsername: row.actorUsername,
    actorRole: row.actorRole,
    action: row.action,
    module: row.module,
    entityType: row.entityType,
    entityId: row.entityId,
    entityLabel: row.entityLabel,
    summary: row.summary,
    status,
    method: row.method,
    path: row.path,
    ipAddress: row.ipAddress,
    userAgent: row.userAgent,
    metadata,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface RecordAuditLogInput {
  actorId?: string | null;
  actorName: string;
  actorUsername?: string | null;
  actorRole?: string | null;
  action: string;
  module: string;
  entityType: string;
  entityId?: string | null;
  entityLabel?: string | null;
  summary: string;
  status?: AuditStatus;
  method?: string | null;
  path?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * Appends an immutable audit log entry. Never throws so business transactions are never broken by logging.
 */
export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  try {
    const db = await getPrisma();
    const sanitizedMeta = input.metadata
      ? (sanitizeAuditValue(input.metadata) as Prisma.InputJsonValue)
      : undefined;

    await db.auditLog.create({
      data: {
        id: newId('aud'),
        actorId: input.actorId ?? null,
        actorName: truncateText(input.actorName, 160) || 'System',
        actorUsername: truncateText(input.actorUsername, 100),
        actorRole: truncateText(input.actorRole, 60),
        action: truncateText(input.action, 80) || 'UNKNOWN',
        module: truncateText(input.module, 60) || 'SYSTEM',
        entityType: truncateText(input.entityType, 80) || 'Record',
        entityId: truncateText(input.entityId, 120),
        entityLabel: truncateText(input.entityLabel, 200),
        summary: truncateText(input.summary, 500) || input.action,
        status: input.status === 'FAILURE' ? 'FAILURE' : 'SUCCESS',
        method: truncateText(input.method, 16),
        path: truncateText(input.path, 300),
        ipAddress: truncateText(input.ipAddress, 100),
        userAgent: truncateText(input.userAgent, 300),
        metadata: sanitizedMeta,
      },
    });
  } catch (err) {
    console.error('[audit] failed to persist audit log:', (err as Error).message);
  }
}

export interface AuditLogFilters {
  search?: string;
  module?: string;
  action?: string;
  actorId?: string;
  status?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

function parseDateBound(raw: string | undefined, endOfDay: boolean): Date | undefined {
  if (!raw?.trim()) return undefined;
  const trimmed = raw.trim();
  const isoMatch = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const d = isoMatch
    ? new Date(`${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`)
    : new Date(trimmed);
  if (Number.isNaN(d.getTime())) return undefined;
  return d;
}

export function buildAuditWhere(filters?: AuditLogFilters): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};

  if (filters?.module && filters.module !== 'ALL') {
    where.module = filters.module;
  }
  if (filters?.action && filters.action !== 'ALL') {
    where.action = filters.action;
  }
  if (filters?.actorId && filters.actorId !== 'ALL') {
    where.actorId = filters.actorId;
  }
  if (filters?.status === 'SUCCESS' || filters?.status === 'FAILURE') {
    where.status = filters.status;
  }

  const fromDate = parseDateBound(filters?.from, false);
  const toDate = parseDateBound(filters?.to, true);
  if (fromDate || toDate) {
    where.createdAt = {
      ...(fromDate ? { gte: fromDate } : {}),
      ...(toDate ? { lte: toDate } : {}),
    };
  }

  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { summary: { contains: q, mode: 'insensitive' } },
      { entityLabel: { contains: q, mode: 'insensitive' } },
      { entityId: { contains: q, mode: 'insensitive' } },
      { actorName: { contains: q, mode: 'insensitive' } },
      { actorUsername: { contains: q, mode: 'insensitive' } },
      { action: { contains: q, mode: 'insensitive' } },
      { ipAddress: { contains: q, mode: 'insensitive' } },
      { path: { contains: q, mode: 'insensitive' } },
    ];
  }

  return where;
}

/**
 * Returns paginated audit log entries, overall summary KPIs, and filter facets.
 */
export async function listAuditLogs(filters?: AuditLogFilters): Promise<AuditLogsPageData> {
  const db = await getPrisma();
  const where = buildAuditWhere(filters);
  const pageSize = Math.min(100, Math.max(10, Math.trunc(filters?.pageSize ?? 25) || 25));
  const requestedPage = Math.max(1, Math.trunc(filters?.page ?? 1) || 1);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [
    total,
    totalEvents,
    todayEvents,
    failedEvents,
    actorGroups,
    distinctModules,
    distinctActions,
    distinctActors,
  ] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.count(),
    db.auditLog.count({ where: { createdAt: { gte: startOfToday } } }),
    db.auditLog.count({ where: { status: 'FAILURE' } }),
    db.auditLog.groupBy({
      by: ['actorId', 'actorName'],
      _count: { _all: true },
    }),
    db.auditLog.findMany({
      distinct: ['module'],
      select: { module: true },
      orderBy: { module: 'asc' },
    }),
    db.auditLog.findMany({
      distinct: ['action'],
      select: { action: true },
      orderBy: { action: 'asc' },
    }),
    db.auditLog.findMany({
      where: { actorId: { not: null } },
      distinct: ['actorId'],
      select: { actorId: true, actorName: true, actorUsername: true },
      orderBy: { actorName: 'asc' },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);

  const rows = await db.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });

  const actors: AuditLogActorFacet[] = distinctActors.map((a) => ({
    id: a.actorId,
    name: a.actorName,
    username: a.actorUsername,
  }));

  return {
    items: rows.map(mapAuditRow),
    total,
    page,
    pageSize,
    totalPages,
    summary: {
      totalEvents,
      todayEvents,
      failedEvents,
      uniqueActors: actorGroups.length,
    },
    facets: {
      modules: distinctModules.map((m) => m.module),
      actions: distinctActions.map((a) => a.action),
      actors,
    },
  };
}

/**
 * Fetches a single audit log entry by ID or throws 404.
 */
export async function getAuditLogById(id: string): Promise<AuditLogEntry> {
  const db = await getPrisma();
  const row = await db.auditLog.findUnique({ where: { id } });
  if (!row) {
    throw new AppError('Audit log entry not found.', 404);
  }
  return mapAuditRow(row);
}

function escapeCsvCell(value: string | null | undefined): string {
  const raw = value ?? '';
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Exports up to 5,000 matching audit log rows as an RFC 4180 CSV string.
 */
export async function exportAuditLogsCsv(filters?: AuditLogFilters): Promise<string> {
  const db = await getPrisma();
  const where = buildAuditWhere(filters);
  const rows = await db.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 5000,
  });

  const header = [
    'Timestamp',
    'ID',
    'Status',
    'Module',
    'Action',
    'Actor Name',
    'Actor Username',
    'Actor Role',
    'Entity Type',
    'Entity ID',
    'Entity Label',
    'Summary',
    'Method',
    'Path',
    'IP Address',
  ];

  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.createdAt.toISOString(),
        row.id,
        row.status,
        row.module,
        row.action,
        row.actorName,
        row.actorUsername,
        row.actorRole,
        row.entityType,
        row.entityId,
        row.entityLabel,
        row.summary,
        row.method,
        row.path,
        row.ipAddress,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return lines.join('\r\n');
}
