import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateProductOfferDto {
  @ApiProperty({ description: 'Target ProductVariant UUID' })
  @IsUUID()
  variantId!: string;

  @ApiPropertyOptional({ description: 'Offer display title (e.g. Weekend Flash Sale)' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({ description: 'Percentage discount (1 - 95%)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.5)
  @Max(95)
  discountPercent?: number;

  @ApiPropertyOptional({ description: 'Explicit promotional selling price (EGP)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  offerPrice?: number;

  @ApiPropertyOptional({ description: 'Duration in hours (alternative to explicit endsAt)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(8760)
  durationHours?: number;

  @ApiPropertyOptional({ description: 'Offer start ISO timestamp (defaults to now)' })
  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @ApiPropertyOptional({ description: 'Offer end ISO timestamp' })
  @IsOptional()
  @IsDateString()
  endsAt?: string;
}
