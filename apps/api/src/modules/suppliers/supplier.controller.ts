import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../auth.guard';
import { SupplierService } from './supplier.service';

@Controller('suppliers')
@UseGuards(AuthGuard)
export class SupplierController {
  constructor(private readonly service: SupplierService) {}

  @Get() list() { return this.service.findAll(); }
  @Get(':id') get(@Param('id') id: string) { return this.service.findOne(id); }
  @Post() create(@Body() body: any) { return this.service.create(body); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: any) { return this.service.update(id, body); }
  @Delete(':id') remove(@Param('id') id: string) { return this.service.softDelete(id); }
}
