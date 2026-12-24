import { BadRequestException, Body, Controller, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../auth.guard';
import { AssistantService } from './assistant.service';

@Controller('assistant')
@UseGuards(AuthGuard)
export class AssistantController {
  constructor(private readonly service: AssistantService) {}

  @Post('chat')
  chat(@Body() body: any) {
    const message = String(body?.message || '').trim();
    if (!message) throw new BadRequestException('Escribí un mensaje para el asistente');
    return this.service.chat(message);
  }
}
