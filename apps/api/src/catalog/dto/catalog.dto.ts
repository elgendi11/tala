import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

/** Category codes are stable identifiers: uppercase letters, digits and underscores only. */
export const CATEGORY_CODE_REGEX = /^[A-Z][A-Z0-9_]{1,63}$/;

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ListCategoriesQueryDto {
  @ApiPropertyOptional({ description: 'Search by code, English name or Arabic name' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ enum: ['all', 'active', 'inactive'], default: 'all' })
  @IsOptional()
  @IsIn(['all', 'active', 'inactive'])
  status?: 'all' | 'active' | 'inactive';
}

export class CreateCategoryDto {
  @ApiProperty({ example: 'WATCHES', description: 'Uppercase letters, digits and underscores' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @IsNotEmpty()
  @Matches(CATEGORY_CODE_REGEX, {
    message:
      'Category code must start with a letter and contain only uppercase letters, digits and underscores (2-64 chars)',
  })
  code!: string;

  @ApiProperty({ example: 'Watches' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'ساعات' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nameAr!: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nameAr?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}


export class CreateBrandDto {
  @ApiProperty({ example: 'Maison Aurelia' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'دار أوريليا' })
  @IsString()
  @IsNotEmpty()
  nameAr!: string;

  @ApiPropertyOptional({ example: 'Switzerland' })
  @IsOptional()
  @IsString()
  origin?: string;
}

