import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../auth.guard';
import { DebtService } from './debt.service';

@Controller('debts')
@UseGuards(AuthGuard)
export class DebtController {
  constructor(private readonly service: DebtService) {}

  @Get() list(@Query('supplierId') supplierId?: string) { return this.service.findAll(supplierId); }
  @Get(':id') get(@Param('id') id: string) { return this.service.findOne(id); }
  @Post() create(@Body() body: any) { return this.service.create(body); }
  @Post(':id/payments') registerPayment(@Param('id') id: string, @Body() body: any) { return this.service.registerPayment(id, body); }
}
