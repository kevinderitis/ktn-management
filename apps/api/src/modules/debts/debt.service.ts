import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SupplierDebt, SupplierDebtDocument } from './debt.schema';
import { Supplier, SupplierDocument } from '../suppliers/supplier.schema';
import { FinanceTransaction, FinanceTransactionDocument } from '../finance/finance.schema';

@Injectable()
export class DebtService {
  constructor(
    @InjectModel(SupplierDebt.name) private readonly model: Model<SupplierDebtDocument>,
    @InjectModel(Supplier.name) private readonly suppliers: Model<SupplierDocument>,
    @InjectModel(FinanceTransaction.name) private readonly finance: Model<FinanceTransactionDocument>,
  ) {}

  async findAll(supplierId?: string) {
    const filter: any = {};
    if (supplierId) filter.supplierId = supplierId;
    return this.model.find(filter).sort({ date: -1 }).lean();
  }

  async findOne(id: string) {
    const doc = await this.model.findById(id).lean();
    if (!doc) throw new NotFoundException('Deuda no encontrada');
    return doc;
  }

  async create(data: any) {
    if (!data?.supplierId) throw new BadRequestException('Seleccioná un proveedor');
    const supplier: any = await this.suppliers.findOne({ _id: data.supplierId, status: true });
    if (!supplier) throw new BadRequestException('El proveedor seleccionado no existe');
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('El monto de la deuda debe ser mayor a 0');
    try {
      return await this.model.create({
        supplierId: String(supplier._id),
        supplierName: supplier.name,
        description: data.description?.trim() || `Deuda con ${supplier.name}`,
        amount,
        paidAmount: 0,
        status: 'pending',
        date: data.date ? new Date(data.date) : new Date(),
        notes: data.notes?.trim() || '',
        payments: [],
      });
    } catch (e: any) {
      throw new BadRequestException(e.message);
    }
  }

  /** Registra un pago: descuenta de la deuda y genera el egreso en Movimientos. */
  async registerPayment(id: string, data: any) {
    const debt: any = await this.model.findById(id);
    if (!debt) throw new NotFoundException('Deuda no encontrada');

    const paymentMethod = data?.paymentMethod === undefined || data?.paymentMethod === '' ? 'cash' : data.paymentMethod;
    if (!['cash', 'transfer'].includes(paymentMethod)) throw new BadRequestException('Seleccioná el medio de pago: efectivo o transferencia');
    const amount = Number(data?.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Indicá el monto a pagar (mayor a 0)');

    const balance = Number(debt.amount) - Number(debt.paidAmount || 0);
    if (balance <= 0) throw new BadRequestException('Esta deuda ya está saldada');
    if (amount > balance) throw new BadRequestException(`El pago supera el saldo pendiente ($${balance.toLocaleString('es-AR')})`);

    const date = data.date ? new Date(data.date) : new Date();
    const movement = await this.finance.create({
      type: 'expense',
      description: data.description?.trim() || `Pago a ${debt.supplierName}`,
      amount,
      category: '',
      paymentMethod,
      date,
      supplierId: String(debt.supplierId),
      supplierName: debt.supplierName,
      status: true,
    });

    debt.payments = [...(debt.payments || []), { amount, paymentMethod, date, movementId: String(movement._id) }];
    debt.paidAmount = Number(debt.paidAmount || 0) + amount;
    debt.status = debt.paidAmount >= Number(debt.amount) ? 'paid' : 'partial';
    await debt.save();
    return debt.toObject();
  }
}
