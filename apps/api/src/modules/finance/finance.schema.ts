import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type FinanceTransactionDocument = HydratedDocument<FinanceTransaction>;

@Schema({ timestamps: true, collection: 'finance_transactions' })
export class FinanceTransaction {
  @Prop({ required: true, enum: ['income', 'expense'] })
  type!: 'income' | 'expense';

  @Prop({ required: true })
  description!: string;

  @Prop({ required: true })
  amount!: number;

  @Prop({ type: String, default: '' })
  category!: string;

  /** Medio de pago: efectivo o tarjeta. */
  @Prop({ required: true, enum: ['cash', 'transfer'], default: 'cash' })
  paymentMethod!: 'cash' | 'transfer';

  @Prop({ required: true, default: Date.now })
  date!: Date;

  @Prop({ type: Boolean, default: true })
  status!: boolean;

  /** Referencia a producto (solo ingresos/ventas). */
  @Prop({ type: String, default: null })
  productId!: string | null;

  @Prop({ type: String, default: '' })
  productName!: string;

  /** Cantidad vendida en gramos, cuando hay producto. */
  @Prop({ type: Number, default: 0 })
  grams!: number;

  /** Referencia a paciente (compras). */
  @Prop({ type: String, default: null })
  patientId!: string | null;

  @Prop({ type: String, default: '' })
  patientName!: string;

  /** Referencia a proveedor (pagos de deuda). */
  @Prop({ type: String, default: null })
  supplierId!: string | null;

  @Prop({ type: String, default: '' })
  supplierName!: string;

  @Prop({ type: String, default: '' })
  relatedEntity!: string;

  @Prop({ type: String, default: '' })
  notes!: string;
}

export const FinanceTransactionSchema = SchemaFactory.createForClass(FinanceTransaction);
