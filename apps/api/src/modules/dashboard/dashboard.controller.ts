import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../auth.guard';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
@UseGuards(AuthGuard)
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get() kpis() { return this.service.getKpis(); }
  @Get('products-chart') productsChart() { return this.service.getProductsChartData(); }
  @Get('patients-chart') patientsChart() { return this.service.getPatientsChartData(); }
  @Get('finance-chart') financeChart() { return this.service.getFinanceChartData(); }
}
