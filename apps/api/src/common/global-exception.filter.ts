import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { getAppVersion } from './app-version';
import { getRequestId } from './request-context.middleware';

const REDACTED_FIELDS = new Set([
  'password',
  'currentPassword',
  'newPassword',
  'refreshToken',
  'accessToken',
  'authorization',
  'cookie',
  'cardNumber',
  'cvv',
  'email',
  'phone',
  'mobile',
  'address',
  'taxNumber',
]);

function redactObject(val: unknown): unknown {
  if (!val || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(redactObject);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    out[k] = REDACTED_FIELDS.has(k) || REDACTED_FIELDS.has(k.toLowerCase()) ? '[REDACTED]' : redactObject(v);
  }
  return out;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId = getRequestId(req);
    const version = getAppVersion();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let prismaCode: string | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object' && 'message' in body) {
        message = (body as { message: string | string[] }).message;
      } else {
        message = exception.message;
      }
    } else if (exception && typeof exception === 'object' && 'code' in exception) {
      const code = (exception as { code?: string }).code;
      if (typeof code === 'string' && code.startsWith('P')) {
        prismaCode = code;
      }
      if (code === 'P2002') {
        status = HttpStatus.CONFLICT;
        message = 'Duplicate record violates uniqueness constraint';
      } else if (code === 'P2003') {
        status = HttpStatus.BAD_REQUEST;
        message = 'Referenced record does not exist';
      }
    }

    if (status >= 500) {
      const logPayload = {
        event: prismaCode ? 'DATABASE_ERROR' : 'UNHANDLED_API_ERROR',
        requestId,
        version,
        method: req.method,
        path: req.originalUrl || req.url,
        status,
        prismaCode: prismaCode ?? null,
        ip: req.ip,
        body: redactObject(req.body),
        errorName: exception instanceof Error ? exception.name : 'UnknownError',
        errorMessage: exception instanceof Error ? exception.message : String(exception),
      };
      this.logger.error(JSON.stringify(logPayload));
    }

    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-App-Version', version);
    res.status(status).json({
      statusCode: status,
      message,
      requestId,
      timestamp: new Date().toISOString(),
      path: req.originalUrl || req.url,
    });
  }
}
