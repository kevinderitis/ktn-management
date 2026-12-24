import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Product, ProductDocument } from './product.schema';

@Injectable()
export class ProductService {
  constructor(@InjectModel(Product.name) private readonly model: Model<ProductDocument>) {}

  async findAll() {
    return this.model.find({ active: true }).sort({ name: 1 }).lean();
  }

  async findOne(id: string) {
    const doc = await this.model.findById(id).lean();
    if (!doc) throw new NotFoundException('Producto no encontrado');
    return doc;
  }

  async create(data: any) {
    const name = data?.name?.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');
    const stock = data.stock === undefined || data.stock === '' ? 0 : Number(data.stock);
    if (!Number.isFinite(stock) || stock < 0) throw new BadRequestException('El stock inicial debe ser 0 o mayor');
    const pricePerGram = Number(data.pricePerGram);
    if (!Number.isFinite(pricePerGram) || pricePerGram < 0) throw new BadRequestException('Indicá el precio por gramo');
    try {
      return await this.model.create({ name, stock, pricePerGram, active: true });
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
    if (data.pricePerGram !== undefined) {
      const price = Number(data.pricePerGram);
      if (!Number.isFinite(price) || price < 0) throw new BadRequestException('Precio por gramo inválido');
      patch.pricePerGram = price;
    }
    if (data.stock !== undefined) {
      const stock = Number(data.stock);
      if (!Number.isFinite(stock) || stock < 0) throw new BadRequestException('Stock inválido');
      patch.stock = stock;
    }
    const doc = await this.model.findByIdAndUpdate(id, patch, { new: true, runValidators: true });
    if (!doc) throw new NotFoundException('Producto no encontrado');
    return doc;
  }

  /** Suma gramos al stock actual. */
  async addStock(id: string, amountRaw: any) {
    const amount = Number(amountRaw);
    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Indicá cuántos gramos sumar (mayor a 0)');
    const doc = await this.model.findOneAndUpdate({ _id: id, active: true }, { $inc: { stock: amount } }, { new: true });
    if (!doc) throw new NotFoundException('Producto no encontrado');
    return doc;
  }

  /** Borrado permanente del documento (los movimientos históricos conservan el nombre como snapshot). */
  async remove(id: string) {
    const doc = await this.model.findByIdAndDelete(id);
    if (!doc) throw new NotFoundException('Producto no encontrado');
    return doc;
  }
}
