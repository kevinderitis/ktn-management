import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../auth.guard';
import { FinanceService } from './finance.service';

@Controller('finance')
@UseGuards(AuthGuard)
export class FinanceController {
  constructor(private readonly service: FinanceService) {}

  @Get() list(@Query('patientId') patientId?: string) { return this.service.findAll(patientId); }
  @Get(':id') get(@Param('id') id: string) { return this.service.findOne(id); }
  @Post() create(@Body() body: any) { return this.service.create(body); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: any) { return this.service.update(id, body); }
  @Delete(':id') remove(@Param('id') id: string) { return this.service.softDelete(id); }
}
