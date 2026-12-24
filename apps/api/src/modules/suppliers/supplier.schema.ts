import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type SupplierDocument = HydratedDocument<Supplier>;

@Schema({ timestamps: true, collection: 'suppliers' })
export class Supplier {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ type: String, default: '' })
  contact!: string;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: Boolean, default: true })
  status!: boolean;
}

export const SupplierSchema = SchemaFactory.createForClass(Supplier);
