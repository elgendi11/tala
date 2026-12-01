import { Body, Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { SearchService } from './search.service';

export class GlobalSearchQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}

@ApiTags('Global Search')
@ApiBearerAuth()
@Controller('v1/search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @ApiOperation({
    summary: 'Permission-aware global search across invoices, customers, suppliers, purchases, and SKUs',
  })
  globalSearch(@CurrentUser() actor: AuthenticatedUser, @Query() query: GlobalSearchQueryDto) {
    return this.searchService.searchAll(actor, query.q ?? '');
  }
}
