import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export const PASSWORD_POLICY_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/;

export const PASSWORD_POLICY_MESSAGE =
  'Password must be 8+ chars with uppercase, lowercase, number, and special character';

export class LoginDto {
  @ApiProperty({ example: 'admin@tala.luxury' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Tala@2026!' })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class QuickLoginDto {
  @ApiProperty({ example: 'CASHIER' })
  @IsString()
  @IsNotEmpty()
  roleCode!: string;
}

export class RefreshTokenDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  refreshToken?: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  @Matches(PASSWORD_POLICY_REGEX, { message: PASSWORD_POLICY_MESSAGE })
  newPassword!: string;
}
