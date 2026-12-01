import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { getAppVersion } from '../common/app-version';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('Health')
@Controller('v1/health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'API liveness probe' })
  liveness() {
    return {
      status: 'ok',
      service: 'tala-api',
      version: getAppVersion(),
      environment: process.env.NODE_ENV || 'development',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('db')
  @ApiOperation({ summary: 'PostgreSQL database readiness probe' })
  async readiness() {
    const start = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'ok',
        database: 'up',
        version: getAppVersion(),
        environment: process.env.NODE_ENV || 'development',
        latencyMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        version: getAppVersion(),
        timestamp: new Date().toISOString(),
      });
    }
  }
}
