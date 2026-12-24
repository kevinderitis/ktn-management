import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Supplier, SupplierDocument } from './supplier.schema';
import { SupplierDebt, SupplierDebtDocument } from '../debts/debt.schema';

@Injectable()
export class SupplierService {
  constructor(
    @InjectModel(Supplier.name) private readonly model: Model<SupplierDocument>,
    @InjectModel(SupplierDebt.name) private readonly debts: Model<SupplierDebtDocument>,
  ) {}

  async findAll() {
    return this.model.find({ status: true }).sort({ name: 1 }).lean();
  }

  async findOne(id: string) {
    const doc = await this.model.findById(id).lean();
    if (!doc) throw new NotFoundException('Proveedor no encontrado');
    return doc;
  }

  async create(data: any) {
    const name = data?.name?.trim();
    if (!name) throw new BadRequestException('El nombre del proveedor es obligatorio');
    try {
      return await this.model.create({
        name,
        contact: data.contact?.trim() || '',
        notes: data.notes?.trim() || '',
        status: true,
      });
    } catch (e: any) {
      throw new BadRequestException(e.message);
    }
  }

  async update(id: string, data: any) {
    const patch: any = {};
    if (data.name !== undefined) {
      if (!String(data.name).trim()) throw new BadRequestException('El nombre es obligatorio');
      patch.name = String(data.name).trim();
    }
    if (data.contact !== undefined) patch.contact = String(data.contact).trim();
    if (data.notes !== undefined) patch.notes = String(data.notes).trim();
    const doc = await this.model.findByIdAndUpdate(id, patch, { new: true, runValidators: true });
    if (!doc) throw new NotFoundException('Proveedor no encontrado');
    return doc;
  }

  async softDelete(id: string) {
    const pending = await this.debts.find({ supplierId: id }).lean();
    const balance = pending.reduce((s, d) => s + Math.max(0, Number(d.amount) - Number(d.paidAmount || 0)), 0);
    if (balance > 0) {
      throw new BadRequestException(`El proveedor tiene deuda pendiente ($${balance.toLocaleString('es-AR')}). Registrá los pagos o saldá la deuda antes de darlo de baja.`);
    }
    const doc = await this.model.findByIdAndUpdate(id, { status: false }, { new: true });
    if (!doc) throw new NotFoundException('Proveedor no encontrado');
    return doc;
  }
}
