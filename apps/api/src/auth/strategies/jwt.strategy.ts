import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from '../auth.service';
import { AuthenticatedUser } from '../decorators/current-user.decorator';
import { resolveJwtAccessSecret } from '../../common/env-validation';

export interface JwtAccessPayload {
  sub: string;
  email: string;
  storeId: string;
  roles: string[];
  permissions: string[];
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly authService: AuthService
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: resolveJwtAccessSecret(configService),
    });
  }

  async validate(payload: JwtAccessPayload): Promise<AuthenticatedUser> {
    const activeUser = await this.authService.loadActiveUserById(payload.sub);
    if (!activeUser) {
      throw new UnauthorizedException('Session invalid or user disabled');
    }
    return activeUser;
  }
}

