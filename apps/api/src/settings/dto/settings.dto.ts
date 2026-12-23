import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateStoreSettingsDto {
  @ApiPropertyOptional({ example: 'TALA Accessories' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  storeName?: string;

  @ApiPropertyOptional({ example: 'تلا للإكسسوارات' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  storeNameAr?: string;

  @ApiPropertyOptional({ example: 'حي الجامعة، الفيوم', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  storeAddress?: string | null;

  @ApiPropertyOptional({ enum: ['ar', 'en'] })
  @IsOptional()
  @IsIn(['ar', 'en'])
  defaultLanguage?: 'ar' | 'en';

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  taxEnabled?: boolean;

  @ApiPropertyOptional({ default: 0, minimum: 0, maximum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  defaultTaxRate?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  taxNumber?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowNegativeStock?: boolean;
}

