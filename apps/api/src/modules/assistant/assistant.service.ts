import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Product, ProductDocument } from '../../products/product.schema';
import { Patient, PatientDocument } from '../patients/patient.schema';
import { FinanceTransaction, FinanceTransactionDocument } from '../finance/finance.schema';

const money = (n: number) => `$${Number(n || 0).toLocaleString('es-AR')}`;
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

@Injectable()
export class AssistantService {
  constructor(
    @InjectModel(Product.name) private readonly products: Model<ProductDocument>,
    @InjectModel(Patient.name) private readonly patients: Model<PatientDocument>,
    @InjectModel(FinanceTransaction.name) private readonly finance: Model<FinanceTransactionDocument>,
  ) {}

  async chat(messageRaw: string) {
    const message = normalize(messageRaw || '');
    const [productDocs, patientDocs, txns] = await Promise.all([
      this.products.find({ active: true }).sort({ name: 1 }).lean(),
      this.patients.find({ status: true }).sort({ registrationDate: -1 }).lean(),
      this.finance.find({ status: true }).sort({ date: -1 }).lean(),
    ]);
    const income = txns.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const expense = txns.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);

    if (message.includes('hola') || message.includes('ayuda') || message.includes('que podes') || message.includes('que sabes')) {
      const reply = `Hola. Puedo ayudarte con datos de la plataforma. Probá: "¿cuánto stock hay?", "resumen de finanzas", "¿cuántos pacientes tengo?" o "últimos movimientos". La conexión con OpenAI se incorpora en la próxima etapa.`;
      return { reply };
    }

    if (/(stock|inventario|producto|gramos)/.test(message)) {
      // Si nombró un producto puntual, responder por ese.
      const named = productDocs.find((p) => message.includes(normalize(p.name)));
      if (named) {
        return { reply: `${named.name}: quedan ${named.stock} g en stock, a ${money(named.pricePerGram)} por gramo.` };
      }
      if (productDocs.length === 0) return { reply: 'Todavía no hay productos cargados. Creá el primero desde la sección Productos.' };
      const lines = productDocs.map((p) => `• ${p.name}: ${p.stock} g (${money(p.pricePerGram)}/g)`).join('\n');
      const total = productDocs.reduce((s, p) => s + Number(p.stock), 0);
      return { reply: `Stock actual (total ${total} g):\n${lines}` };
    }

    if (/(paciente|pacientes|quien|quienes)/.test(message)) {
      if (patientDocs.length === 0) return { reply: 'Todavía no hay pacientes cargados.' };
      const names = patientDocs.slice(0, 8).map((p) => p.name).join(', ');
      return { reply: `Tenés ${patientDocs.length} paciente(s) activo(s). Los más recientes: ${names}.` };
    }

    if (/(ultimo|reciente|historial|movimiento|ultimos)/.test(message) && message.includes('movimiento')) {
      if (txns.length === 0) return { reply: 'Todavía no hay movimientos registrados.' };
      const lines = txns.slice(0, 5).map((t) => `• ${t.description}: ${t.type === 'income' ? '+' : '−'}${money(t.amount)} (${new Date(t.date).toLocaleDateString('es-AR')})`).join('\n');
      return { reply: `Últimos movimientos:\n${lines}` };
    }

    if (/(finanza|balance|ingreso|egreso|dinero|plata|monto|cuanto hay|resumen)/.test(message)) {
      return { reply: `Resumen financiero: ingresos ${money(income)}, egresos ${money(expense)}, balance ${money(income - expense)} (${txns.length} movimiento(s) en total).` };
    }

    return {
      reply: `Todavía no entiendo esa consulta, pero puedo responder sobre stock, finanzas, pacientes y últimos movimientos. Probá: "¿cuánto stock hay?" o "resumen de finanzas". (OpenAI se conecta en la próxima etapa.)`,
    };
  }
}
