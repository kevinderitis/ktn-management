import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type SupplierDebtDocument = HydratedDocument<SupplierDebt>;

@Schema({ _id: false })
export class DebtPayment {
  @Prop({ required: true })
  amount!: number;

  @Prop({ required: true, enum: ['cash', 'transfer'], default: 'cash' })
  paymentMethod!: 'cash' | 'transfer';

  @Prop({ type: Date, default: Date.now })
  date!: Date;

  @Prop({ type: String, default: null })
  movementId!: string | null;
}

const DebtPaymentSchema = SchemaFactory.createForClass(DebtPayment);

@Schema({ timestamps: true, collection: 'supplier_debts' })
export class SupplierDebt {
  @Prop({ required: true })
  supplierId!: string;

  @Prop({ type: String, default: '' })
  supplierName!: string;

  @Prop({ required: true })
  description!: string;

  /** Monto total de la deuda asumida. */
  @Prop({ required: true, min: 0 })
  amount!: number;

  /** Total ya pagado. */
  @Prop({ type: Number, default: 0, min: 0 })
  paidAmount!: number;

  @Prop({ required: true, enum: ['pending', 'partial', 'paid'], default: 'pending' })
  status!: 'pending' | 'partial' | 'paid';

  @Prop({ type: Date, default: Date.now })
  date!: Date;

  @Prop({ type: [DebtPaymentSchema], default: [] })
  payments!: DebtPayment[];

  @Prop({ type: String, default: '' })
  notes!: string;
}

export const SupplierDebtSchema = SchemaFactory.createForClass(SupplierDebt);
