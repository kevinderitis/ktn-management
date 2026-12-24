import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ProductDocument = HydratedDocument<Product>;

@Schema({ timestamps: true, collection: 'products' })
export class Product {
  @Prop({ required: true, trim: true })
  name!: string;

  /** Stock actual, siempre en gramos. */
  @Prop({ type: Number, default: 0, min: 0 })
  stock!: number;

  /** Precio de venta por gramo (ARS). */
  @Prop({ type: Number, required: true, min: 0 })
  pricePerGram!: number;

  @Prop({ type: Boolean, default: true })
  active!: boolean;
}

export const ProductSchema = SchemaFactory.createForClass(Product);
