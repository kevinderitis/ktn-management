import { BadRequestException, Body, Controller, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../../auth.guard';
import { AssistantService } from './assistant.service';
import { OpenAiService } from './openai.service';

@Controller('assistant')
@UseGuards(AuthGuard)
export class AssistantController {
  constructor(
    private readonly assistantService: AssistantService,
    private readonly openAiService: OpenAiService,
  ) {}

  @Post('chat')
  chat(@Req() req: any, @Body() body: any) {
    return this.assistantService.chat(req.user.sub, body?.sessionId, body?.message);
  }

  @Post('confirm')
  confirm(@Req() req: any, @Body() body: any) {
    return this.assistantService.confirm(req.user.sub, body?.sessionId);
  }

  @Post('cancel')
  cancel(@Req() req: any, @Body() body: any) {
    return this.assistantService.cancel(req.user.sub, body?.sessionId);
  }

  @Post('transcribe')
  @UseInterceptors(FileInterceptor('audio', { storage: memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }))
  async transcribe(@UploadedFile() file: any) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('No se recibió audio. Grabá un mensaje e intentá de nuevo.');
    }
    const text = await this.openAiService.transcribe(file.buffer, file.originalname, file.mimetype);
    return { text };
  }
}
