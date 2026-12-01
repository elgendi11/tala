import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'currentPassword',
  'newPassword',
  'refreshToken',
  'accessToken',
  'tokenHash',
]);

function sanitize(obj: unknown): Prisma.InputJsonValue | undefined {
  if (obj === null || obj === undefined) return undefined;
  if (typeof obj !== 'object') return obj as Prisma.InputJsonValue;
  if (obj instanceof Date) return obj.toISOString();
  if (typeof (obj as { toJSON?: () => unknown }).toJSON === 'function') {
    const jsonVal = (obj as { toJSON: () => unknown }).toJSON();
    return (typeof jsonVal === 'object' && jsonVal !== null
      ? sanitize(jsonVal)
      : jsonVal) as Prisma.InputJsonValue;
  }
  if (Array.isArray(obj)) return obj.map(sanitize) as Prisma.InputJsonValue;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(k)) continue;
    out[k] = sanitize(v);
  }
  return out as Prisma.InputJsonValue;
}

export interface AuditEntryInput {
  storeId: string;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  ipAddress?: string | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntryInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          storeId: entry.storeId,
          userId: entry.userId ?? null,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          beforeData: sanitize(entry.beforeData),
          afterData: sanitize(entry.afterData),
          ipAddress: entry.ipAddress ?? null,
        },
      });
    } catch (err) {
      this.logger.error(
        JSON.stringify({
          event: 'AUDIT_LOG_PERSIST_FAILED',
          storeId: entry.storeId,
          action: entry.action,
          entityType: entry.entityType,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    }
  }
}

