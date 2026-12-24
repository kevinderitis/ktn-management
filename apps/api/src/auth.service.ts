import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import * as argon2 from 'argon2';
import { User, UserDocument } from './user.schema';

const PIN_REGEX = /^\d{4}$/;
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  async validateUser(email: string, password: string): Promise<UserDocument | null> {
    const user = await this.userModel.findOne({ email: email.toLowerCase() });
    if (!user || !user.status) return null;

    try {
      const valid = await argon2.verify(user.passwordHash, password);
      if (!valid) return null;
    } catch {
      return null;
    }

    return user;
  }

  async login(user: UserDocument) {
    const payload = { sub: String(user._id), email: user.email };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: {
        id: String(user._id),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        roleCodes: user.roleCodes,
        permissions: user.permissions,
        pwaPinEnabled: !!user.pwaPinEnabled,
      },
    };
  }

  async getProfile(userId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('Usuario no encontrado');
    return {
      id: String(user._id),
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roleCodes: user.roleCodes,
      permissions: user.permissions,
      status: user.status,
      pwaPinEnabled: !!user.pwaPinEnabled,
      registrationDate: (user as any).createdAt || null,
      createdAt: (user as any).createdAt || null,
    };
  }

  async setPin(userId: string, pin: unknown, currentPin?: unknown) {
    this.assertPinFormat(pin);
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('Usuario no encontrado');

    if (user.pwaPinEnabled) {
      if (!currentPin) throw new BadRequestException('Indicá tu PIN actual para cambiarlo');
      await this.checkPin(user, String(currentPin));
    }

    user.pwaPinHash = await argon2.hash(String(pin));
    user.pwaPinEnabled = true;
    user.failedPinAttempts = 0;
    user.pinLockedUntil = null;
    await user.save();
    return { pwaPinEnabled: true };
  }

  async verifyPin(userId: string, pin: unknown) {
    this.assertPinFormat(pin);
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('Usuario no encontrado');
    if (!user.pwaPinEnabled) return { unlocked: true, pwaPinEnabled: false };

    await this.checkPin(user, String(pin));
    user.failedPinAttempts = 0;
    user.pinLockedUntil = null;
    user.lastLoginAt = new Date();
    await user.save();
    return { unlocked: true, pwaPinEnabled: true };
  }

  async disablePin(userId: string, pin: unknown) {
    this.assertPinFormat(pin);
    const user = await this.userModel.findById(userId);
    if (!user) throw new UnauthorizedException('Usuario no encontrado');
    if (!user.pwaPinEnabled) return { pwaPinEnabled: false };

    await this.checkPin(user, String(pin));
    user.pwaPinEnabled = false;
    user.pwaPinHash = null;
    user.failedPinAttempts = 0;
    user.pinLockedUntil = null;
    await user.save();
    return { pwaPinEnabled: false };
  }

  private assertPinFormat(pin: unknown) {
    if (!PIN_REGEX.test(String(pin ?? ''))) {
      throw new BadRequestException('El PIN debe ser de 4 dígitos numéricos');
    }
  }

  /** Verifica el PIN contra el hash. Si falla, cuenta el intento y bloquea tras MAX_ATTEMPTS. */
  private async checkPin(user: UserDocument, pin: string) {
    if (user.pinLockedUntil && new Date(user.pinLockedUntil).getTime() > Date.now()) {
      const minutes = Math.max(1, Math.ceil((new Date(user.pinLockedUntil).getTime() - Date.now()) / 60000));
      throw new UnauthorizedException(`PIN bloqueado por demasiados intentos. Intentá en ${minutes} minuto(s)`);
    }
    this.assertPinFormat(pin);

    let valid = false;
    try {
      valid = !!user.pwaPinHash && (await argon2.verify(user.pwaPinHash, pin));
    } catch {
      valid = false;
    }

    if (!valid) {
      const attempts = (user.failedPinAttempts || 0) + 1;
      if (attempts >= MAX_ATTEMPTS) {
        user.failedPinAttempts = 0;
        user.pinLockedUntil = new Date(Date.now() + LOCK_MINUTES * 60000);
        await user.save();
        throw new UnauthorizedException(`PIN incorrecto. Cuenta bloqueada por ${LOCK_MINUTES} minutos`);
      }
      user.failedPinAttempts = attempts;
      await user.save();
      throw new UnauthorizedException(`PIN incorrecto. Te quedan ${MAX_ATTEMPTS - attempts} intento(s)`);
    }
  }
}
