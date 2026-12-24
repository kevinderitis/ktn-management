import { Controller, Get } from '@nestjs/common';

@Controller()
export class HealthController {
  @Get()
  getHealth() {
    return {
      status: 'ok',
      service: 'ktn-api',
      timestamp: new Date().toISOString(),
    };
  }
}
