import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'WATCHES' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Watches' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'ساعات' })
  @IsString()
  @IsNotEmpty()
  nameAr!: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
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

