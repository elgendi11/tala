import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const envLogger = new Logger('EnvValidation');
const PLACEHOLDER_PATTERNS = ['CHANGE_ME', 'dev-only', 'secret-change-me'];

export function isWeakOrPlaceholderSecret(secret: string | undefined): boolean {
  if (!secret || secret.trim().length < 32) return true;
  return PLACEHOLDER_PATTERNS.some((p) => secret.includes(p));
}

export function resolveJwtAccessSecret(config?: ConfigService): string {
  const secret = config?.get<string>('JWT_ACCESS_SECRET') ?? process.env.JWT_ACCESS_SECRET;
  const nodeEnv = config?.get<string>('NODE_ENV') ?? process.env.NODE_ENV ?? 'development';

  if (nodeEnv === 'production' || nodeEnv === 'staging') {
    if (isWeakOrPlaceholderSecret(secret)) {
      throw new Error(
        'FATAL SECURITY ERROR: JWT_ACCESS_SECRET must be at least 32 characters and non-placeholder in production/staging.'
      );
    }
    return secret!;
  }

  return secret && secret.trim().length > 0 ? secret : 'tala-local-test-only-ephemeral-key-2026';
}

export function validateProductionConfig(): void {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (nodeEnv !== 'production' && nodeEnv !== 'staging') {
    return;
  }

  const errors: string[] = [];
  if (!process.env.DATABASE_URL) {
    errors.push('DATABASE_URL is required');
  }
  if (isWeakOrPlaceholderSecret(process.env.JWT_ACCESS_SECRET)) {
    errors.push('JWT_ACCESS_SECRET must be >= 32 characters and not a placeholder');
  }
  if (isWeakOrPlaceholderSecret(process.env.JWT_REFRESH_SECRET)) {
    errors.push('JWT_REFRESH_SECRET must be >= 32 characters and not a placeholder');
  }
  const corsOrigin = process.env.CORS_ORIGIN?.trim();
  if (!corsOrigin || corsOrigin === '*') {
    errors.push('CORS_ORIGIN must specify explicit origin(s) and never "*" with credentials=true');
  }

  if (errors.length > 0) {
    throw new Error(`Startup environment validation failed: ${errors.join('; ')}`);
  }

  const dbUrl = process.env.DATABASE_URL || '';
  if (!dbUrl.includes('connection_limit=')) {
    envLogger.warn(
      'DATABASE_URL does not set Prisma ?connection_limit= (recommended: connection_limit=20&pool_timeout=10 against Postgres max_connections=100).'
    );
  }
}

export function getAllowedCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGIN || 'http://localhost:5173';
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

const PRIVATE_IPV4_RE =
  /^(127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
const MDNS_LOCAL_RE = /^[a-z0-9-]+\.local$/i;

export function isAllowedOrigin(origin: string): boolean {
  if (getAllowedCorsOrigins().includes(origin)) {
    return true;
  }

  if (process.env.ALLOW_LAN_ORIGINS !== 'true') {
    return false;
  }

  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.port !== '' && parsed.port !== '8443') return false;
    const host = parsed.hostname;
    return host === 'localhost' || PRIVATE_IPV4_RE.test(host) || MDNS_LOCAL_RE.test(host);
  } catch {
    return false;
  }
}

