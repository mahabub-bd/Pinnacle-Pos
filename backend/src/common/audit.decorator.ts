import { SetMetadata } from '@nestjs/common';
import type { AuditModule } from '../domain/types';
import type { AuthenticatedRequest } from './auth.guard';

export const AUDIT_EVENT_KEY = 'pinnacle:audit_event';

export interface AuditContext {
  req: AuthenticatedRequest;
  body: Record<string, unknown>;
  params: Record<string, string>;
  query: Record<string, unknown>;
  response?: unknown;
  error?: unknown;
}

export interface AuditActorOverride {
  id?: string | null;
  fullName?: string;
  username?: string | null;
  roleCode?: string | null;
}

export interface AuditEventOptions {
  action: string;
  failureAction?: string;
  module: AuditModule;
  entityType: string;
  skip?: boolean;
  getEntityId?: (ctx: AuditContext) => string | null | undefined;
  getEntityLabel?: (ctx: AuditContext) => string | null | undefined;
  getSummary?: (ctx: AuditContext) => string;
  getFailureSummary?: (ctx: AuditContext) => string;
  getActor?: (ctx: AuditContext) => AuditActorOverride | null;
}

/**
 * Attaches structured audit trail metadata to a controller handler.
 */
export const AuditEvent = (options: AuditEventOptions) =>
  SetMetadata(AUDIT_EVENT_KEY, options);
