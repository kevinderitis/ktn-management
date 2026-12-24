import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true, collection: 'users' })
export class User {
  @Prop({ required: true, unique: true, lowercase: true })
  email!: string;

  @Prop({ required: true })
  passwordHash!: string;

  @Prop({ required: true, minlength: 2 })
  firstName!: string;

  @Prop({ required: true, minlength: 2 })
  lastName!: string;

  @Prop({ type: Boolean, default: true })
  status!: boolean;

  @Prop({ type: Date, default: Date.now })
  lastLoginAt!: Date;

  @Prop({ type: [String], default: [] })
  roleCodes!: string[];

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({ type: Boolean, default: false })
  pwaPinEnabled!: boolean;

  @Prop({ type: String, default: null })
  pwaPinHash!: string | null;

  @Prop({ type: Number, default: 0 })
  failedPinAttempts!: number;

  @Prop({ type: Date, default: null })
  pinLockedUntil!: Date | null;
}

export const UserSchema = SchemaFactory.createForClass(User);
