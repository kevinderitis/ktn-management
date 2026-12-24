import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { FinanceTransaction, FinanceTransactionDocument } from './finance.schema';
import { Product, ProductDocument } from '../../products/product.schema';
import { Patient, PatientDocument } from '../patients/patient.schema';

@Injectable()
export class FinanceService {
  constructor(
    @InjectModel(FinanceTransaction.name) private readonly model: Model<FinanceTransactionDocument>,
    @InjectModel(Product.name) private readonly products: Model<ProductDocument>,
    @InjectModel(Patient.name) private readonly patients: Model<PatientDocument>,
  ) {}

  async findAll(patientId?: string) {
    const filter: any = { status: true };
    if (patientId) filter.patientId = patientId;
    return this.model.find(filter).sort({ date: -1 }).lean();
  }

  async findOne(id: string) {
    const doc = await this.model.findById(id).lean();
    if (!doc) throw new NotFoundException('Movimiento no encontrado');
    return doc;
  }

  async create(data: any) {
    if (!['income', 'expense'].includes(data?.type)) throw new BadRequestException('Seleccioná si es un ingreso o un egreso');
    const paymentMethod = data.paymentMethod === undefined || data.paymentMethod === '' ? 'cash' : data.paymentMethod;
    if (!['cash', 'transfer'].includes(paymentMethod)) throw new BadRequestException('Seleccioná el medio de pago: efectivo o transferencia');
    const type = data.type as 'income' | 'expense';
    const gramsRaw = data.grams === undefined || data.grams === '' ? 0 : Number(data.grams);
    if (!Number.isFinite(gramsRaw) || gramsRaw < 0) throw new BadRequestException('Los gramos deben ser 0 o mayores');
    const grams = gramsRaw;

    let product: any = null;
    let decremented = false;
    if (data.productId) {
      if (type !== 'income') throw new BadRequestException('Un producto solo puede asociarse a un ingreso (venta)');
      product = await this.products.findOne({ _id: data.productId, active: true });
      if (!product) throw new BadRequestException('El producto seleccionado no existe');
      if (grams > 0) {
        const updated = await this.products.findOneAndUpdate(
          { _id: product._id, active: true, stock: { $gte: grams } },
          { $inc: { stock: -grams } },
          { new: true },
        );
        if (!updated) throw new BadRequestException(`Stock insuficiente de "${product.name}": quedan ${product.stock} g`);
        decremented = true;
      }
    }

    let patientName = '';
    if (data.patientId) {
      const patient: any = await this.patients.findOne({ _id: data.patientId, status: true });
      if (!patient) {
        if (decremented) await this.products.updateOne({ _id: product._id }, { $inc: { stock: grams } });
        throw new BadRequestException('El paciente seleccionado no existe');
      }
      patientName = patient.name;
    }

    let amount = data.amount === undefined || data.amount === '' ? NaN : Number(data.amount);
    if (!Number.isFinite(amount) && product && grams > 0) {
      amount = grams * Number(product.pricePerGram);
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      if (decremented) await this.products.updateOne({ _id: product._id }, { $inc: { stock: grams } });
      throw new BadRequestException('Indicá el monto (mayor a 0)');
    }

    const description = data.description?.trim()
      || (product ? `Venta de ${product.name}${grams ? ` (${grams} g)` : ''}${patientName ? ` a ${patientName}` : ''}` : type === 'income' ? 'Ingreso' : 'Egreso');

    try {
      return await this.model.create({
        type,
        description,
        amount,
        category: data.category?.trim() || '',
        paymentMethod,
        date: data.date ? new Date(data.date) : new Date(),
        productId: product ? String(product._id) : null,
        productName: product ? product.name : '',
        grams: product ? grams : 0,
        patientId: data.patientId ? String(data.patientId) : null,
        patientName,
        notes: data.notes || '',
        status: true,
      });
    } catch (e: any) {
      if (decremented) await this.products.updateOne({ _id: product._id }, { $inc: { stock: grams } });
      throw new BadRequestException(e.message);
    }
  }

  async update(id: string, data: any) {
    const doc = await this.model.findByIdAndUpdate(id, data, { new: true, runValidators: true });
    if (!doc) throw new NotFoundException('Movimiento no encontrado');
    return doc;
  }

  /** Anula el movimiento y, si fue una venta con gramos, devuelve el stock. */
  async softDelete(id: string) {
    const existing: any = await this.model.findById(id);
    if (!existing) throw new NotFoundException('Movimiento no encontrado');
    if (!existing.status) return existing;
    const doc = await this.model.findByIdAndUpdate(id, { status: false }, { new: true });
    if (existing.productId && Number(existing.grams) > 0) {
      await this.products.updateOne({ _id: existing.productId }, { $inc: { stock: Number(existing.grams) } });
    }
    return doc;
  }
}
