import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class OpenCashShiftDto {
  @ApiPropertyOptional({ description: 'Cash register UUID (defaults to store primary register)' })
  @IsOptional()
  @IsUUID()
  cashRegisterId?: string;

  @ApiProperty({ example: 2000 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  openingCash!: number;

  @ApiPropertyOptional({
    example: 2000,
    description:
      'Fresh physical cash placed into the drawer at shift open (not carried over from prior shifts). Recorded so store cashbox balance matches opening cash.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  addedCash?: number;
}

export enum ShiftCashMovementDirection {
  CASH_IN = 'CASH_IN',
  CASH_OUT = 'CASH_OUT',
}

export class CreateCashMovementDto {
  @ApiProperty({ enum: ShiftCashMovementDirection })
  @IsEnum(ShiftCashMovementDirection)
  type!: ShiftCashMovementDirection;

  @ApiProperty({ example: 500 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  approvedById?: string;
}

export class CloseCashShiftDto {
  @ApiPropertyOptional({
    example: 2450,
    description:
      'Actual physical cash counted before closing withdrawal. Omit to reconcile cleanly with expectedCash (zero variance).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  actualCounted?: number;

  @ApiPropertyOptional({
    example: 2450,
    description:
      'Physical cash swept/withdrawn from the drawer on shift close (recorded as a normal CASH_OUT movement rather than a variance).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  withdrawAmount?: number;

  @ApiPropertyOptional({
    description: 'Optional note for the closing cash withdrawal movement.',
  })
  @IsOptional()
  @IsString()
  withdrawReason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  supervisorApprovedById?: string;
}

export class ListShiftsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

