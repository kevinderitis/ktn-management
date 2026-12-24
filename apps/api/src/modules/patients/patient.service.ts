import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Patient, PatientDocument } from './patient.schema';

@Injectable()
export class PatientService {
  constructor(@InjectModel(Patient.name) private readonly model: Model<PatientDocument>) {}

  async findAll() {
    return this.model.find({ status: true }).sort({ registrationDate: -1 }).lean();
  }

  async findOne(id: string) {
    const doc = await this.model.findById(id).lean();
    if (!doc) throw new NotFoundException('Paciente no encontrado');
    return doc;
  }

  async create(data: any) {
    const name = data?.name?.trim();
    if (!name) throw new BadRequestException('El nombre es obligatorio');
    try {
      // Solo nombre: la fecha de ingreso se guarda sola.
      return await this.model.create({ name, registrationDate: new Date(), status: true });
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
    const doc = await this.model.findByIdAndUpdate(id, patch, { new: true, runValidators: true });
    if (!doc) throw new NotFoundException('Paciente no encontrado');
    return doc;
  }

  async softDelete(id: string) {
    const doc = await this.model.findByIdAndUpdate(id, { status: false }, { new: true });
    if (!doc) throw new NotFoundException('Paciente no encontrado');
    return doc;
  }
}
