import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, from, throwError } from 'rxjs';
import { catchError, mergeMap } from 'rxjs/operators';
import { recordAuditLog, sanitizeAuditValue } from '../domain/audit-service';
import { AppError } from '../domain/db';
import {
  AUDIT_EVENT_KEY,
  type AuditContext,
  type AuditEventOptions,
} from './audit.decorator';
import type { AuthenticatedRequest } from './auth.guard';

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

const RESPONSE_SUMMARY_KEYS = [
  'id',
  'receiptNo',
  'referenceNo',
  'shiftNo',
  'stocktakeNo',
  'returnNo',
  'sku',
  'code',
  'name',
  'fullName',
  'username',
  'status',
  'totalMinor',
  'amountMinor',
  'paidMinor',
  'dueMinor',
  'deleted',
  'updated',
  'ok',
] as const;

function extractClientIp(req: AuthenticatedRequest): string | null {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0]?.trim() || null;
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return xff[0]?.split(',')[0]?.trim() || null;
  }
  return req.ip || req.socket?.remoteAddress || null;
}

function extractResponseSummary(response: unknown): Record<string, unknown> | undefined {
  if (!response || typeof response !== 'object' || Array.isArray(response)) {
    return undefined;
  }
  const rec = response as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of RESPONSE_SUMMARY_KEYS) {
    if (rec[key] !== undefined) {
      out[key] = rec[key];
    }
  }
  if (rec.user && typeof rec.user === 'object') {
    const u = rec.user as Record<string, unknown>;
    out.user = {
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      roleCode: u.roleCode,
    };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function extractErrorInfo(err: unknown): { status: number; message: string } {
  if (err instanceof AppError) {
    return { status: err.status, message: err.message };
  }
  if (err instanceof HttpException) {
    const body = err.getResponse();
    const msg =
      typeof body === 'string'
        ? body
        : typeof body === 'object' && body !== null && 'message' in body
          ? Array.isArray((body as { message: unknown }).message)
            ? ((body as { message: unknown[] }).message).join(', ')
            : String((body as { message: unknown }).message)
          : err.message;
    return { status: err.getStatus(), message: msg };
  }
  if (err instanceof Error) {
    return { status: 500, message: err.message };
  }
  return { status: 500, message: String(err) };
}

function buildFallbackMeta(
  req: AuthenticatedRequest,
): Pick<AuditEventOptions, 'action' | 'module' | 'entityType'> {
  const path = (req.originalUrl || req.url || '').split('?')[0] ?? '';
  const seg = path.replace(/^\/api\//, '').split('/')[0]?.toUpperCase() || 'SYSTEM';
  const action = `${req.method}_${seg.replace(/[^A-Z0-9]+/g, '_')}`;
  return {
    action,
    module: seg as AuditEventOptions['module'],
    entityType: seg,
  };
}

function safeCall<T>(fn: (() => T) | undefined): T | undefined {
  if (!fn) return undefined;
  try {
    return fn();
  } catch {
    return undefined;
  }
}

/**
 * Global NestJS interceptor that records append-only audit log entries for all mutating HTTP requests.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const method = (req.method || 'GET').toUpperCase();
    if (!MUTATING_METHODS.has(method)) {
      return next.handle();
    }

    const meta = this.reflector.getAllAndOverride<AuditEventOptions | undefined>(
      AUDIT_EVENT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (meta?.skip) {
      return next.handle();
    }

    const path = (req.originalUrl || req.url || '').split('?')[0] ?? '';
    const ipAddress = extractClientIp(req);
    const userAgentHeader = req.headers['user-agent'];
    const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader : null;

    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};
    const params =
      req.params && typeof req.params === 'object'
        ? (req.params as Record<string, string>)
        : {};
    const query =
      req.query && typeof req.query === 'object'
        ? (req.query as Record<string, unknown>)
        : {};

    const fallback = buildFallbackMeta(req);
    const moduleName = meta?.module ?? fallback.module;
    const entityType = meta?.entityType ?? fallback.entityType;

    const resolveActor = (ctx: AuditContext) => {
      const override = safeCall(() => meta?.getActor?.(ctx));
      const user = req.user;
      return {
        actorId: override && 'id' in override ? (override.id ?? null) : (user?.id ?? null),
        actorName: override?.fullName ?? user?.fullName ?? 'System',
        actorUsername:
          override && 'username' in override
            ? (override.username ?? null)
            : (user?.username ?? null),
        actorRole:
          override && 'roleCode' in override
            ? (override.roleCode ?? null)
            : (user?.roleCode ?? null),
      };
    };

    const sanitizedBody = sanitizeAuditValue(body);

    return next.handle().pipe(
      mergeMap((response) => {
        const ctx: AuditContext = { req, body, params, query, response };
        const actor = resolveActor(ctx);
        const respRec =
          response && typeof response === 'object' && !Array.isArray(response)
            ? (response as Record<string, unknown>)
            : undefined;

        const entityId =
          safeCall(() => meta?.getEntityId?.(ctx)) ??
          (typeof respRec?.id === 'string' ? respRec.id : params.id ?? null);
        const entityLabel = safeCall(() => meta?.getEntityLabel?.(ctx)) ?? null;
        const action = meta?.action ?? fallback.action;
        const summary =
          safeCall(() => meta?.getSummary?.(ctx)) ??
          `${action} ${entityType}${entityLabel ? ` (${entityLabel})` : entityId ? ` (${entityId})` : ''}`;

        const metadata: Record<string, unknown> = {};
        if (Object.keys(params).length > 0) metadata.params = params;
        if (
          sanitizedBody &&
          typeof sanitizedBody === 'object' &&
          Object.keys(sanitizedBody as Record<string, unknown>).length > 0
        ) {
          metadata.requestBody = sanitizedBody;
        }
        const responseSummary = extractResponseSummary(response);
        if (responseSummary) metadata.responseSummary = responseSummary;

        return from(
          recordAuditLog({
            ...actor,
            action,
            module: moduleName,
            entityType,
            entityId,
            entityLabel,
            summary,
            status: 'SUCCESS',
            method,
            path,
            ipAddress,
            userAgent,
            metadata: Object.keys(metadata).length > 0 ? metadata : null,
          }).then(() => response),
        );
      }),
      catchError((err: unknown) => {
        const ctx: AuditContext = { req, body, params, query, error: err };
        const actor = resolveActor(ctx);
        const errorInfo = extractErrorInfo(err);
        const action = meta?.failureAction ?? meta?.action ?? fallback.action;
        const entityId =
          safeCall(() => meta?.getEntityId?.(ctx)) ?? (params.id ?? null);
        const entityLabel = safeCall(() => meta?.getEntityLabel?.(ctx)) ?? null;
        const summary =
          safeCall(() => meta?.getFailureSummary?.(ctx)) ??
          `${action} failed: ${errorInfo.message}`;

        const metadata: Record<string, unknown> = {
          error: errorInfo,
        };
        if (Object.keys(params).length > 0) metadata.params = params;
        if (
          sanitizedBody &&
          typeof sanitizedBody === 'object' &&
          Object.keys(sanitizedBody as Record<string, unknown>).length > 0
        ) {
          metadata.requestBody = sanitizedBody;
        }

        return from(
          recordAuditLog({
            ...actor,
            action,
            module: moduleName,
            entityType,
            entityId,
            entityLabel,
            summary,
            status: 'FAILURE',
            method,
            path,
            ipAddress,
            userAgent,
            metadata,
          }),
        ).pipe(mergeMap(() => throwError(() => err)));
      }),
    );
  }
}
