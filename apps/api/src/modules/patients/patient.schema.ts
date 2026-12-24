import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PatientDocument = HydratedDocument<Patient>;

@Schema({ timestamps: true, collection: 'patients' })
export class Patient {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ type: Boolean, default: true })
  status!: boolean;

  /** Se guarda sola al crear el paciente. */
  @Prop({ type: Date, default: Date.now })
  registrationDate!: Date;
}

export const PatientSchema = SchemaFactory.createForClass(Patient);
