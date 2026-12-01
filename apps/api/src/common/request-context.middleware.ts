import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import * as crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { getAppVersion } from './app-version';

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{8,64}$/;
const opLogger = new Logger('OperationalTelemetry');

export interface RequestWithContext extends Request {
  requestId?: string;
  __talaContextBound?: boolean;
}

export function resolveRequestId(rawHeader?: string | string[]): string {
  const candidate = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (candidate && SAFE_REQUEST_ID_REGEX.test(candidate.trim())) {
    return candidate.trim();
  }
  return crypto.randomUUID();
}

export function getRequestId(req?: Request): string {
  const typed = req as RequestWithContext | undefined;
  if (typed?.requestId) return typed.requestId;
  return resolveRequestId(req?.headers?.[REQUEST_ID_HEADER]);
}

export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const typedReq = req as RequestWithContext;
  if (typedReq.__talaContextBound) {
    next();
    return;
  }
  typedReq.__talaContextBound = true;

  const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
  const version = getAppVersion();
  const startTime = Date.now();

  typedReq.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-App-Version', version);

  res.on('finish', () => {
    const durationMs = Date.now() - startTime;
    const status = res.statusCode;
    const path = (req.originalUrl || req.url || '').split('?')[0];
    const actor = (req as Request & { user?: { id?: string; storeId?: string } }).user;

    const basePayload = {
      requestId,
      method: req.method,
      path,
      status,
      durationMs,
      ip: req.ip,
      userId: actor?.id ?? null,
      storeId: actor?.storeId ?? null,
      version,
    };

    if (path.includes('/pos/checkout') && status >= 400) {
      opLogger.error(JSON.stringify({ event: 'POS_CHECKOUT_FAILED', ...basePayload }));
      return;
    }

    if (status === 401) {
      opLogger.warn(JSON.stringify({ event: 'AUTH_FAILURE', ...basePayload }));
      return;
    }

    if (status === 403) {
      opLogger.warn(JSON.stringify({ event: 'RBAC_DENIED', ...basePayload }));
      return;
    }

    if (process.env.LOG_HTTP_ACCESS === 'true') {
      opLogger.log(JSON.stringify({ event: 'HTTP_ACCESS', ...basePayload }));
    }
  });

  next();
}

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    requestContextMiddleware(req, res, next);
  }
}

