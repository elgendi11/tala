import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CustomersService } from './customers.service';
import {
  CreateCustomerDto,
  ListCustomersQueryDto,
  LookupCustomerQueryDto,
  QuickCustomerDto,
  UpdateCustomerDto,
} from './dto/customers.dto';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';

@ApiTags('Customers')
@ApiBearerAuth()
@Controller('v1/customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @RequirePermissions('customers:view')
  @ApiOperation({ summary: 'List customers with search and tier filter' })
  findAll(@Query() query: ListCustomersQueryDto) {
    return this.customersService.findAll(query);
  }

  @Get('lookup')
  @RequirePermissions('customers:view')
  @ApiOperation({ summary: 'Find a customer by phone number (POS)' })
  lookup(@Query() query: LookupCustomerQueryDto) {
    return this.customersService.lookupByPhone(query.phone);
  }

  @Get('marketing-contacts')
  @Roles('OWNER', 'SUPER_ADMIN', 'STORE_MANAGER')
  @RequirePermissions('customers:view')
  @ApiOperation({ summary: 'Customers who opted in to offers messaging (owner/manager only)' })
  marketingContacts() {
    return this.customersService.listMarketingContacts();
  }

  @Post()
  @RequirePermissions('customers:create')
  @ApiOperation({ summary: 'Register customer' })
  create(@Body() dto: CreateCustomerDto) {
    return this.customersService.create(dto);
  }

  @Post('quick')
  @RequirePermissions('customers:create')
  @ApiOperation({ summary: 'POS quick capture: find-or-create customer by phone' })
  quick(@Body() dto: QuickCustomerDto) {
    return this.customersService.quickUpsert(dto);
  }

  @Patch(':id')
  @RequirePermissions('customers:edit')
  @ApiOperation({ summary: 'Update customer details' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerDto) {
    return this.customersService.update(id, dto);
  }
}
