import { Body, Controller, Get, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('login')
  async login(@Body() body: { email: string; password: string }) {
    if (!body?.email || !body?.password) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    const user = await this.authService.validateUser(body.email, body.password);

    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    return this.authService.login(user);
  }

  @Get('profile')
  @UseGuards(AuthGuard)
  profile(@Req() req: any) {
    return this.authService.getProfile(req.user.sub);
  }

  @Post('pin/set')
  @UseGuards(AuthGuard)
  setPin(@Req() req: any, @Body() body: any) {
    return this.authService.setPin(req.user.sub, body?.pin, body?.currentPin);
  }

  @Post('pin/verify')
  @UseGuards(AuthGuard)
  verifyPin(@Req() req: any, @Body() body: any) {
    return this.authService.verifyPin(req.user.sub, body?.pin);
  }

  @Post('pin/disable')
  @UseGuards(AuthGuard)
  disablePin(@Req() req: any, @Body() body: any) {
    return this.authService.disablePin(req.user.sub, body?.pin);
  }
}
