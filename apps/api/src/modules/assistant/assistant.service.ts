import { BadRequestException, Injectable } from '@nestjs/common';
import { ProductService } from '../../products/product.service';
import { PatientService } from '../patients/patient.service';
import { SupplierService } from '../suppliers/supplier.service';
import { FinanceService } from '../finance/finance.service';
import { DebtService } from '../debts/debt.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { OpenAiService } from './openai.service';

type OpKind = 'createProduct' | 'createPatient' | 'createSupplier' | 'createMovement' | 'addStock';
type OpStatus = 'collecting' | 'awaiting_confirmation';

interface PendingOp {
  kind: OpKind;
  data: Record<string, any>;
  awaitingField: string | null;
  status: OpStatus;
  userId: string;
  sessionId: string;
  expiresAt: number;
}

const KIND_LABEL: Record<OpKind, string> = {
  createProduct: 'producto',
  createPatient: 'paciente',
  createSupplier: 'proveedor',
  createMovement: 'movimiento',
  addStock: 'stock',
};

const TOOL_TO_KIND: Record<string, OpKind> = {
  create_product: 'createProduct',
  create_patient: 'createPatient',
  create_supplier: 'createSupplier',
  create_movement: 'createMovement',
  add_stock: 'addStock',
};

type ChatTurn = { role: 'user' | 'assistant'; content: string; at: number };
const HISTORY_MAX_MSGS = 20; // últimos 10 turnos (user+assistant)
const HISTORY_TTL_MS = 24 * 60 * 60 * 1000;
const HISTORY_MAX_CHARS = 800;

const normalize = (s: string) =>
  String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const money = (n: any) => `$${Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;

const WORD_NUMBERS: Record<string, number> = {
  cero: 0, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50,
  sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200,
  trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700,
  ochocientos: 800, novecientos: 900,
};

function parseNumber(raw: string): number | null {
  let s = String(raw || '').trim().toLowerCase().replace(/\$/g, '');
  const mil = /\bmil\b/.test(s);
  s = s.replace(/\bmil\b/g, '').trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return mil ? n * 1000 : n;
}

function spokenToDigits(text: string): string {
  return text.replace(/\b(cero|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos)\b/gi, (m) => {
    const v = WORD_NUMBERS[normalize(m)];
    return v === undefined ? m : String(v);
  });
}

const NUM = String.raw`(\d[\d.,]*\s*(?:mil)?)`;

@Injectable()
export class AssistantService {
  private readonly sessions = new Map<string, PendingOp>();
  private readonly history = new Map<string, ChatTurn[]>();

  constructor(
    private readonly openAi: OpenAiService,
    private readonly productsService: ProductService,
    private readonly patientsService: PatientService,
    private readonly suppliersService: SupplierService,
    private readonly financeService: FinanceService,
    private readonly debtsService: DebtService,
    private readonly dashboardService: DashboardService,
  ) {}

  private pushHistory(key: string, role: 'user' | 'assistant', content: string) {
    const now = Date.now();
    const list = (this.history.get(key) || []).filter((m) => now - m.at < HISTORY_TTL_MS);
    list.push({ role, content: String(content || '').slice(0, HISTORY_MAX_CHARS), at: now });
    while (list.length > HISTORY_MAX_MSGS) list.shift();
    this.history.set(key, list);
  }

  private historyForModel(key: string): ChatTurn[] {
    const now = Date.now();
    return (this.history.get(key) || []).filter((m) => now - m.at < HISTORY_TTL_MS).slice(-HISTORY_MAX_MSGS);
  }

  // ------------------------------------------------------------------ chat
  async chat(userId: string, sessionIdRaw: string | undefined, messageRaw: string) {
    const message = String(messageRaw || '').trim();
    if (!message) throw new BadRequestException('Escribí un mensaje para el asistente');
    const sessionId = String(sessionIdRaw || 'default').slice(0, 80);
    const key = `${userId}:${sessionId}`;
    this.pushHistory(key, 'user', message);
    const result = await this.handleChat(userId, sessionId, key, message);
    this.pushHistory(key, 'assistant', result.reply);
    return result;
  }

  private async handleChat(userId: string, sessionId: string, key: string, message: string) {
    let pending = this.getValidPending(key);

    if (pending && this.isCancelIntent(message)) {
      this.sessions.delete(key);
      return { reply: `Perfecto, cancelé el registro del ${KIND_LABEL[pending.kind]}. No se guardó nada. ¿En qué te ayudo?`, state: 'idle', pending: null };
    }

    // Confirmación de un candidato buscado por nombre similar (paciente/producto).
    if (pending?.kind === 'createMovement') {
      if (pending.data._patientCandidate && this.isConfirmIntent(message)) {
        pending.data.patientId = pending.data._patientCandidate.id;
        pending.data.patientName = pending.data._patientCandidate.name;
        delete pending.data._patientCandidate;
      } else if (pending.data._productCandidate && this.isConfirmIntent(message)) {
        pending.data.productId = pending.data._productCandidate.id;
        pending.data.productName = pending.data._productCandidate.name;
        delete pending.data._productCandidate;
      }
    }

    if (pending?.status === 'awaiting_confirmation' && this.isConfirmIntent(message)) {
      return this.executePending(key, pending);
    }

    // Interpretación con OpenAI (si está configurada) — nunca dispara escrituras por sí sola.
    let toolUsed = false;
    let note = '';
    let toolCall: { toolName: string | null; args: Record<string, any>; text: string | null } = { toolName: null, args: {}, text: null };
    try {
      toolCall = await this.openAi.interpret(
        message,
        pending ? { kind: pending.kind, status: pending.status, data: pending.data } : null,
        this.historyForModel(key),
      );
    } catch {
      note = ' (Nota: OpenAI no respondió, usé el intérprete local.)';
    }

    const isSearchTool = toolCall.toolName === 'search_patients' || toolCall.toolName === 'search_products';
    const dispenseIntent = this.detectDispenseIntent(message);
    const movementIntent = isSearchTool && (pending?.kind === 'createMovement' || dispenseIntent || this.detectCreateKind(message) === 'createMovement');
    if (movementIntent && toolCall.args?.query) {
      if (!pending) {
        pending = this.newPending(userId, sessionId, 'createMovement');
        if (dispenseIntent) { pending.data._dispense = true; pending.data.type = 'income'; }
        this.sessions.set(key, pending);
      }
      const q = String(toolCall.args.query).slice(0, 120);
      if (toolCall.toolName === 'search_patients') {
        if (normalize(q) !== normalize(pending.data.patientName || '')) { delete pending.data.patientId; delete pending.data._patientCandidate; }
        pending.data.patientName = q;
      } else {
        if (normalize(q) !== normalize(pending.data.productName || '')) { delete pending.data.productId; delete pending.data._productCandidate; }
        pending.data.productName = q;
      }
      toolUsed = true;
    } else if (toolCall.toolName?.startsWith('get_') || toolCall.toolName?.startsWith('search_')) {
      const reply = await this.runQueryTool(toolCall.toolName, toolCall.args, message);
      return { reply: reply + note, state: 'success', pending: pending ? this.publicPending(pending, this.missingFor(pending)) : null };
    }

    const toolKind = toolCall.toolName ? TOOL_TO_KIND[toolCall.toolName] : undefined;
    if (toolKind && !pending) {
      pending = this.newPending(userId, sessionId, toolKind);
      if (toolKind === 'createMovement' && this.detectDispenseIntent(message)) {
        pending.data._dispense = true;
        pending.data.type = 'income';
      }
      this.sessions.set(key, pending);
    }
    if (pending && toolKind && toolKind === pending.kind) {
      this.mergeSanitized(pending, toolCall.args, false);
      toolUsed = true;
    }

    // Respuesta conversacional del modelo (saludos, ayuda, explicaciones):
    // sin operación pendiente ni herramienta, ese texto es la respuesta válida.
    // Excepción: si el mensaje expresa una intención de alta/suma, manda el flujo
    // conversacional del backend (el modelo a veces pregunta en vez de llamar la tool).
    if (!pending && !toolUsed && toolCall.text && !this.detectCreateKind(message) && !this.detectAddStockIntent(message) && !this.detectDispenseIntent(message)) {
      return { reply: toolCall.text + note, state: 'success', pending: null };
    }

    // Fallback / complemento determinístico local (siempre corre, sin inventar datos).
    if (!pending) {
      if (this.detectDispenseIntent(message)) {
        pending = this.newPending(userId, sessionId, 'createMovement');
        pending.data._dispense = true;
        pending.data.type = 'income';
        this.sessions.set(key, pending);
      } else if (this.detectAddStockIntent(message)) {
        pending = this.newPending(userId, sessionId, 'addStock');
        this.sessions.set(key, pending);
      } else {
        const queryReply = await this.tryQueryIntent(message);
        if (queryReply) return { reply: queryReply + note, state: 'success', pending: null };
        const kind = this.detectCreateKind(message);
        if (kind) {
          pending = this.newPending(userId, sessionId, kind);
          this.sessions.set(key, pending);
        }
      }
    }

    if (!pending) {
      return {
        reply: 'No estoy seguro de qué necesitás. Puedo ayudarte a crear un producto, un paciente, un proveedor o un movimiento, o consultar stock, pacientes, proveedores, deuda y últimos movimientos.' + note,
        state: 'idle',
        pending: null,
      };
    }

    this.sessions.set(key, pending);
    await this.applyRuleExtraction(message, pending, toolUsed);

    // Resolver referencias por nombre antes de decidir faltantes.
    if (pending.kind === 'addStock') {
      const unresolved = await this.resolveProductRef(pending.data);
      if (unresolved) {
        pending.awaitingField = 'productName';
        pending.status = 'collecting';
        return { reply: unresolved.reply, state: 'waiting_for_information', pending: this.publicPending(pending, ['productName']) };
      }
    }
    if (pending.kind === 'createMovement') {
      // Regla fija: sin especificación de egreso, el movimiento es un ingreso.
      if (!pending.data.type) pending.data.type = 'income';
      if (!pending.data.paymentMethod && !pending.data._dispense) pending.data.paymentMethod = 'cash';
      const unresolved = await this.resolveMovementRefs(pending.data);
      if (unresolved) {
        pending.awaitingField = unresolved.field;
        pending.status = 'collecting';
        return { reply: unresolved.reply, state: 'waiting_for_information', pending: this.publicPending(pending, [unresolved.field]) };
      }
      if (pending.data.productId && Number(pending.data.grams) > 0 && (pending.data._dispense || pending.data.amount === undefined || pending.data.amount === null || pending.data.amount === '')) {
        const products = await this.productsService.findAll();
        const product = products.find((p: any) => String(p._id) === String(pending.data.productId));
        if (product) pending.data.amount = Number(pending.data.grams) * Number(product.pricePerGram);
      }
    }

    const missing = this.missingFor(pending);
    if (missing.length > 0) {
      pending.status = 'collecting';
      pending.awaitingField = missing[0];
      return { reply: this.questionFor(pending, missing[0]) + note, state: 'waiting_for_information', pending: this.publicPending(pending, missing) };
    }

    pending.status = 'awaiting_confirmation';
    pending.awaitingField = null;
    const warning = await this.duplicateWarning(pending);
    const summary = this.buildSummary(pending) + (warning ? `\nOjo: ${warning}` : '');
    return {
      reply: `${summary}\n¿Confirmás? Respondé "sí" para guardar, modificá cualquier dato si querés corregirlo, o "cancelar" para descartar.` + note,
      state: 'waiting_for_confirmation',
      pending: this.publicPending(pending, []),
    };
  }

  async confirm(userId: string, sessionIdRaw?: string) {
    const sessionId = String(sessionIdRaw || 'default').slice(0, 80);
    const key = `${userId}:${sessionId}`;
    this.pushHistory(key, 'user', 'Sí, confirmo.');
    const pending = this.getValidPending(key);
    let result;
    if (!pending) {
      result = { reply: 'No hay ninguna operación pendiente para confirmar.', state: 'error', pending: null };
    } else if (pending.status !== 'awaiting_confirmation') {
      const missing = this.missingFor(pending);
      result = { reply: `Todavía faltan datos: ${this.questionFor(pending, missing[0])}`, state: 'waiting_for_information', pending: this.publicPending(pending, missing) };
    } else {
      result = await this.executePending(key, pending);
    }
    this.pushHistory(key, 'assistant', result.reply);
    return result;
  }

  async cancel(userId: string, sessionIdRaw?: string) {
    const sessionId = String(sessionIdRaw || 'default').slice(0, 80);
    const key = `${userId}:${sessionId}`;
    this.pushHistory(key, 'user', 'Cancelar.');
    const pending = this.getValidPending(key);
    this.sessions.delete(key);
    const result = !pending
      ? { reply: 'No hay ninguna operación en curso para cancelar.', state: 'idle', pending: null }
      : { reply: `Cancelado. No se registró el ${KIND_LABEL[pending.kind]}.`, state: 'idle', pending: null };
    this.pushHistory(key, 'assistant', result.reply);
    return result;
  }

  // -------------------------------------------------------------- ejecución
  private async executePending(key: string, pending: PendingOp) {
    // Se borra ANTES de ejecutar: un reintento nunca duplica la operación.
    this.sessions.delete(key);
    try {
      const created: any = await this.executeByKind(pending);
      return { reply: this.successReply(pending, created), state: 'success', pending: null };
    } catch (e: any) {
      const msg = e?.message && typeof e.message === 'string' ? e.message : 'Error interno al ejecutar la operación';
      return { reply: `No pude concretar el registro del ${KIND_LABEL[pending.kind]}: ${msg}`, state: 'error', pending: null };
    }
  }

  private async executeByKind(pending: PendingOp): Promise<any> {
    const d = pending.data;
    switch (pending.kind) {
      case 'createProduct':
        return this.productsService.create({ name: d.name, stock: Number(d.stock), pricePerGram: Number(d.pricePerGram) });
      case 'createPatient':
        return this.patientsService.create({ name: d.name });
      case 'createSupplier':
        return this.suppliersService.create({ name: d.name, contact: d.contact || '', notes: d.notes || '' });
      case 'addStock':
        return this.productsService.addStock(d.productId, Number(d.amount));
      case 'createMovement':
        return this.financeService.create({
          type: d.type,
          paymentMethod: d.paymentMethod || 'cash',
          description: d.description || '',
          amount: d.amount,
          date: d.date || undefined,
          productId: d.productId || undefined,
          patientId: d.patientId || undefined,
          grams: d.grams || 0,
        });
    }
  }

  private successReply(pending: PendingOp, created: any): string {
    const d = pending.data;
    switch (pending.kind) {
      case 'createProduct':
        return `Listo. Registré el producto "${created.name}" con ${created.stock} g de stock inicial a ${money(created.pricePerGram)}/g.`;
      case 'createPatient':
        return `Listo. Registré al paciente "${created.name}". La fecha de ingreso quedó guardada automáticamente.`;
      case 'createSupplier':
        return `Listo. Registré el proveedor "${created.name}".`;
      case 'addStock':
        return `Listo. Sumé ${d.amount} g a "${created.name}". El stock ahora es ${created.stock} g.`;
      case 'createMovement': {
        const tipo = created.type === 'income' ? 'ingreso' : 'egreso';
        const metodo = created.paymentMethod === 'transfer' ? 'transferencia' : 'efectivo';
        return `Listo. Registré el ${tipo} de ${money(created.amount)} (${metodo})${created.description ? `: ${created.description}` : ''}.`;
      }
    }
  }

  // ------------------------------------------------------------------ state
  private newPending(userId: string, sessionId: string, kind: OpKind): PendingOp {
    return {
      kind,
      data: {},
      awaitingField: null,
      status: 'collecting',
      userId,
      sessionId,
      expiresAt: Date.now() + 15 * 60 * 1000,
    };
  }

  private getValidPending(key: string): PendingOp | null {
    const pending = this.sessions.get(key);
    if (!pending) return null;
    if (Date.now() > pending.expiresAt) {
      this.sessions.delete(key);
      return null;
    }
    return pending;
  }

  private publicPending(pending: PendingOp, missing: string[]) {
    const data = { ...pending.data };
    for (const k of Object.keys(data)) if (k.startsWith('_')) delete data[k];
    return { kind: pending.kind, status: pending.status, data, missing };
  }

  private missingFor(pending: PendingOp): string[] {
    const d = pending.data;
    const empty = (v: any) => v === undefined || v === null || (typeof v === 'string' && !v.trim());
    switch (pending.kind) {
      case 'createProduct': {
        const out: string[] = [];
        if (empty(d.name)) out.push('name');
        if (empty(d.stock)) out.push('stock');
        if (empty(d.pricePerGram)) out.push('pricePerGram');
        return out;
      }
      case 'createPatient':
      case 'createSupplier':
        return empty(d.name) ? ['name'] : [];
      case 'addStock': {
        const out: string[] = [];
        if (empty(d.productName) && empty(d.productId)) out.push('productName');
        if (empty(d.amount)) out.push('amount');
        return out;
      }
      case 'createMovement': {
        if (d._dispense) {
          const out: string[] = [];
          if (empty(d.productName) && empty(d.productId)) out.push('productName');
          if (empty(d.patientName) && empty(d.patientId)) out.push('patientName');
          if (empty(d.grams) || Number(d.grams) <= 0) out.push('grams');
          if (empty(d.paymentMethod)) out.push('paymentMethod');
          return out;
        }
        if (!d.type) d.type = 'income';
        if (pending.data.type === 'expense' && !pending.data.paymentMethod) pending.data.paymentMethod = 'cash';
        const out: string[] = [];
        if (!['income', 'expense'].includes(d.type)) out.push('type');
        const hasAmount = !empty(d.amount);
        const canDerive = !!d.productId && Number(d.grams) > 0;
        if (!hasAmount && !canDerive) out.push('amount');
        if (d.type === 'expense' && empty(d.description)) out.push('description');
        return out;
      }
    }
  }

  private questionFor(pending: PendingOp, field: string): string {
    const d = pending.data;
    switch (pending.kind) {
      case 'createProduct':
        if (field === 'name') return 'Perfecto, empecemos con el producto. ¿Cómo se llama?';
        if (field === 'stock') return `¿Cuántos gramos de stock inicial tiene${d.name ? ` ${d.name}` : ''}?`;
        return '¿Cuál es el precio de venta por gramo?';
      case 'createPatient':
        return 'Perfecto. ¿Cómo se llama el paciente?';
      case 'createSupplier':
        return 'Perfecto. ¿Cómo se llama el proveedor?';
      case 'addStock':
        if (field === 'productName') return 'Perfecto. ¿A qué producto le sumamos stock? Decime el nombre tal cual está cargado.';
        return '¿Cuántos gramos querés sumar?';
      case 'createMovement':
        if (field === 'productName') return '¿Qué producto dispensamos? Decime el nombre tal cual está cargado y lo buscamos.';
        if (field === 'patientName') return '¿A qué paciente se lo dispensamos? Decime el nombre tal cual está cargado y lo buscamos; si hay parecidos, te lo confirmo.';
        if (field === 'grams') return d.productName ? `¿Cuántos gramos de ${d.productName} dispensamos?` : '¿Cuántos gramos dispensamos?';
        if (field === 'paymentMethod') return '¿Es en efectivo o por transferencia?';
        if (field === 'type') return '¿Es un ingreso o un egreso? Lo necesito para registrarlo bien.';
        if (field === 'amount') return '¿De cuánto es el monto?';
        if (field === 'description') return '¿Cuál es el concepto del egreso?';
        if (field === 'productName') return '¿Qué producto? Decime el nombre tal cual está cargado.';
        if (field === 'patientName') return '¿Qué paciente? Decime el nombre tal cual está cargado.';
        return '¿Qué dato falta?';
    }
  }

  private buildSummary(pending: PendingOp): string {
    const d = pending.data;
    switch (pending.kind) {
      case 'createProduct':
        return `Ya tengo todos los datos. Voy a registrar el producto "${d.name}" con stock inicial de ${d.stock} g y precio de venta de ${money(d.pricePerGram)}/g.`;
      case 'createPatient':
        return `Voy a registrar al paciente "${d.name}" (la fecha de ingreso se guarda automáticamente).`;
      case 'createSupplier':
        return `Voy a registrar el proveedor "${d.name}"${d.contact ? ` (contacto: ${d.contact})` : ''}${d.notes ? ` — notas: ${d.notes}` : ''}.`;
      case 'addStock': {
        const current = d.productStock !== undefined ? ` (actual: ${d.productStock} g · nuevo total: ${Number(d.productStock) + Number(d.amount)} g)` : '';
        return `Voy a sumar ${d.amount} g al stock de "${d.productName}"${current}.`;
      }
      case 'createMovement': {
        const tipo = d.type === 'income' ? 'ingreso' : 'egreso';
        const metodo = d.paymentMethod === 'transfer' ? 'transferencia' : 'efectivo';
        const parts = [`Voy a registrar un ${tipo} de ${money(d.amount)} en ${metodo}`];
        if (d.description) parts.push(`por "${d.description}"`);
        if (d.productName) parts.push(`producto: ${d.productName}${Number(d.grams) > 0 ? ` (${d.grams} g)` : ''}`);
        if (d.patientName) parts.push(`paciente: ${d.patientName}`);
        if (d.date) parts.push(`fecha: ${new Date(`${d.date}T00:00:00`).toLocaleDateString('es-AR')}`);
        return parts.join(' · ') + '.';
      }
    }
  }

  private async duplicateWarning(pending: PendingOp): Promise<string> {
    const d = pending.data;
    try {
      if (pending.kind === 'createProduct' && d.name) {
        const list = await this.productsService.findAll();
        if (list.some((p: any) => normalize(p.name) === normalize(d.name))) return `ya existe un producto llamado "${d.name}". Si es otro distinto, confirmá igual.`;
      }
      if (pending.kind === 'createPatient' && d.name) {
        const list = await this.patientsService.findAll();
        if (list.some((p: any) => normalize(p.name) === normalize(d.name))) return `ya existe un paciente llamado "${d.name}".`;
      }
      if (pending.kind === 'createSupplier' && d.name) {
        const list = await this.suppliersService.findAll();
        if (list.some((s: any) => normalize(s.name) === normalize(d.name))) return `ya existe un proveedor llamado "${d.name}".`;
      }
    } catch { /* la advertencia nunca bloquea */ }
    return '';
  }

  // -------------------------------------------------------------- referencias
  private async resolveMovementRefs(data: Record<string, any>): Promise<{ field: 'productName' | 'patientName'; reply: string } | null> {
    // Si el usuario cambió el nombre buscado, el candidato anterior deja de valer.
    if (data._productCandidate && normalize(data.productName || '') !== normalize(data._productCandidate.name)) delete data._productCandidate;
    if (data._patientCandidate && normalize(data.patientName || '') !== normalize(data._patientCandidate.name)) delete data._patientCandidate;

    if (data.productName && !data.productId && !data._productCandidate) {
      const products = await this.productsService.findAll();
      const match = this.findByName(products, data.productName);
      if (match.kind === 'one') {
        if (normalize(match.item.name) === normalize(data.productName)) {
          data.productId = String(match.item._id);
          data.productName = match.item.name;
        } else {
          // Coincidencia parcial única: se confirma con el usuario antes de aceptarla.
          data._productCandidate = { id: String(match.item._id), name: match.item.name };
          return { field: 'productName', reply: `Encontré un producto parecido: "${match.item.name}". ¿Es ese? Respondé "sí" para confirmarlo o decime el nombre exacto.` };
        }
      } else {
        const available = (match.kind === 'many' ? match.items : products).slice(0, 8).map((p: any) => p.name).join(', ');
        return {
          field: 'productName',
          reply: match.kind === 'many'
            ? `Hay varios productos parecidos a "${data.productName}": ${available}. ¿Cuál es exactamente?`
            : `No encontré un producto llamado "${data.productName}". ¿Cuál es el nombre correcto?${available ? ` Productos cargados: ${available}.` : ''}`,
        };
      }
    }
    if (data.patientName && !data.patientId && !data._patientCandidate) {
      const patients = await this.patientsService.findAll();
      const match = this.findByName(patients, data.patientName);
      if (match.kind === 'one') {
        if (normalize(match.item.name) === normalize(data.patientName)) {
          data.patientId = String(match.item._id);
          data.patientName = match.item.name;
        } else {
          data._patientCandidate = { id: String(match.item._id), name: match.item.name };
          return { field: 'patientName', reply: `Encontré un paciente parecido: "${match.item.name}". ¿Es ese? Respondé "sí" para confirmarlo o decime el nombre exacto.` };
        }
      } else {
        const available = (match.kind === 'many' ? match.items : patients).slice(0, 8).map((p: any) => p.name).join(', ');
        return {
          field: 'patientName',
          reply: match.kind === 'many'
            ? `Hay varios pacientes parecidos a "${data.patientName}": ${available}. ¿Cuál es exactamente?`
            : `No encontré un paciente llamado "${data.patientName}". ¿Cuál es el nombre correcto?${available ? ` Pacientes cargados: ${available}.` : ''}`,
        };
      }
    }
    return null;
  }

  private async resolveProductRef(data: Record<string, any>): Promise<{ field: 'productName'; reply: string } | null> {
    if (!data.productName || data.productId) return null;
    const products = await this.productsService.findAll();
    const match = this.findByName(products, data.productName);
    if (match.kind === 'one') {
      data.productId = String(match.item._id);
      data.productName = match.item.name;
      data.productStock = Number(match.item.stock);
      return null;
    }
    const available = (match.kind === 'many' ? match.items : products).slice(0, 8).map((p: any) => p.name).join(', ');
    return {
      field: 'productName',
      reply: match.kind === 'many'
        ? `Hay varios productos parecidos a "${data.productName}": ${available}. ¿Cuál es exactamente?`
        : `No encontré un producto llamado "${data.productName}". ¿Cuál es el nombre correcto?${available ? ` Productos cargados: ${available}.` : ''}`,
    };
  }

  private findByName(list: any[], name: string): { kind: 'one'; item: any } | { kind: 'many'; items: any[] } | { kind: 'none' } {
    const target = normalize(name);
    const exact = list.filter((x) => normalize(x.name) === target);
    if (exact.length === 1) return { kind: 'one', item: exact[0] };
    if (exact.length > 1) return { kind: 'many', items: exact };
    const partial = list.filter((x) => normalize(x.name).includes(target) || target.includes(normalize(x.name)));
    if (partial.length === 1) return { kind: 'one', item: partial[0] };
    if (partial.length > 1) return { kind: 'many', items: partial };
    return { kind: 'none' };
  }

  // ------------------------------------------------------------------ queries
  private async runQueryTool(toolName: string, args: any, message: string): Promise<string> {
    switch (toolName) {
      case 'get_stock': return this.stockReply(message, args?.productName);
      case 'search_patients': return this.searchPatientsReply(String(args?.query || ''));
      case 'search_products': return this.searchProductsReply(String(args?.query || ''));
      case 'get_patients': return this.patientsReply();
      case 'get_suppliers': return this.suppliersReply();
      case 'get_recent_movements': return this.recentMovementsReply(Number(args?.limit) || 5);
      case 'get_financial_summary': return this.financialSummaryReply();
      default: return 'No pude interpretar esa consulta. Probá pidiéndome stock, pacientes, proveedores, deuda o últimos movimientos.';
    }
  }

  private async tryQueryIntent(message: string): Promise<string | null> {
    const n = normalize(message);
    if (/(que podes|que sabes|como podes|como funciona|ayuda|help|para que sirve|funciones|capacidades|que haces)/.test(n)) {
      return 'Puedo ayudarte a usar la app con lenguaje natural. Por ejemplo:\n• "Quiero registrar un producto nuevo" (te voy preguntando los datos y confirmás)\n• "Necesito dar de alta un paciente que se llama..." \n• "Registrá un proveedor..."\n• "Agregá un ingreso de 50.000 pesos en efectivo por una donación"\n• "¿Cuánto stock hay?" · "Buscame productos con poco stock"\n• "¿Cuántos pacientes tenemos?" · "Mostrame los últimos movimientos" · "Resumen de finanzas"\nAntes de guardar cualquier registro te muestro el resumen y me confirmás.';
    }
    if (/^(hola|buenas|buen dia|buenas tardes)/.test(n) && n.length < 30) {
      return 'Hola. Soy el Asistente de Katana. Puedo registrar productos, pacientes, proveedores y movimientos, o consultar stock, deuda y finanzas. ¿Qué necesitás?';
    }
    if (/stock|inventario/.test(n)) return this.stockReply(message);
    if (/proveedor|deuda/.test(n) && !/(crear|registrar|agregar|nuevo|nueva|alta)/.test(n)) return this.suppliersReply();
    if (/paciente/.test(n) && /(cuant|lista|tenemos|registrad)/.test(n)) return this.patientsReply();
    if (/ultimos movimientos|movimientos recientes|historial de movimientos/.test(n)) return this.recentMovementsReply(5);
    if (/resumen|balance|finanzas|posicion/.test(n)) return this.financialSummaryReply();
    return null;
  }

  private async searchPatientsReply(query: string): Promise<string> {
    const patients = await this.patientsService.findAll();
    const q = normalize(query);
    const matches = q ? patients.filter((p: any) => normalize(p.name).includes(q) || q.includes(normalize(p.name))) : patients;
    if (matches.length === 0) return `No encontré pacientes parecidos a "${query}".${patients.length ? ` Pacientes cargados: ${patients.slice(0, 8).map((p: any) => p.name).join(', ')}.` : ''}`;
    return `Pacientes que coinciden con "${query}":\n${matches.slice(0, 8).map((p: any) => `• ${p.name}`).join('\n')}`;
  }

  private async searchProductsReply(query: string): Promise<string> {
    const products = await this.productsService.findAll();
    const q = normalize(query);
    const matches = q ? products.filter((p: any) => normalize(p.name).includes(q) || q.includes(normalize(p.name))) : products;
    if (matches.length === 0) return `No encontré productos parecidos a "${query}".${products.length ? ` Productos cargados: ${products.slice(0, 8).map((p: any) => p.name).join(', ')}.` : ''}`;
    return `Productos que coinciden con "${query}":\n${matches.slice(0, 8).map((p: any) => `• ${p.name}: ${p.stock} g (${money(p.pricePerGram)}/g)`).join('\n')}`;
  }

  private async stockReply(message: string, productNameArg?: string): Promise<string> {
    const products = await this.productsService.findAll();
    if (products.length === 0) return 'Todavía no hay productos cargados. Podés crear el primero pidiéndome "registrar un producto nuevo".';
    const named = productNameArg || this.knownEntityName(products, message);
    if (named) {
      const found = products.find((p: any) => normalize(p.name) === normalize(named)) || products.find((p: any) => normalize(message).includes(normalize(p.name)));
      if (found) return `${found.name}: quedan ${found.stock} g en stock, a ${money(found.pricePerGram)}/g (valor potencial ${money(Number(found.stock) * Number(found.pricePerGram))}).`;
      return `No encontré un producto llamado "${named}". Productos cargados: ${products.map((p: any) => p.name).join(', ')}.`;
    }
    const n = normalize(message);
    if (/poco|bajo|queda/.test(n)) {
      const sorted = [...products].sort((a: any, b: any) => Number(a.stock) - Number(b.stock)).slice(0, 5);
      return `Productos con menos stock:\n${sorted.map((p: any) => `• ${p.name}: ${p.stock} g`).join('\n')}`;
    }
    const total = products.reduce((s: number, p: any) => s + Number(p.stock), 0);
    return `Stock actual (total ${total} g):\n${products.map((p: any) => `• ${p.name}: ${p.stock} g (${money(p.pricePerGram)}/g)`).join('\n')}`;
  }

  private async patientsReply(): Promise<string> {
    const patients = await this.patientsService.findAll();
    if (patients.length === 0) return 'Todavía no hay pacientes registrados.';
    const names = patients.slice(0, 8).map((p: any) => p.name).join(', ');
    return `Tenés ${patients.length} paciente(s) registrado(s). Los más recientes: ${names}.`;
  }

  private async suppliersReply(): Promise<string> {
    const [suppliers, debts] = await Promise.all([this.suppliersService.findAll(), this.debtsService.findAll()]);
    if (suppliers.length === 0) return 'Todavía no hay proveedores registrados.';
    const pendingBySupplier = new Map<string, number>();
    for (const d of debts as any[]) {
      const pending = Math.max(0, Number(d.amount) - Number(d.paidAmount || 0));
      if (pending > 0) pendingBySupplier.set(d.supplierId, (pendingBySupplier.get(d.supplierId) || 0) + pending);
    }
    const total = [...pendingBySupplier.values()].reduce((a, b) => a + b, 0);
    const lines = suppliers.map((s: any) => {
      const pending = pendingBySupplier.get(String(s._id)) || 0;
      return `• ${s.name}: ${pending > 0 ? `debe ${money(pending)}` : 'sin deuda'}`;
    });
    return `Proveedores (${suppliers.length}) · deuda pendiente total ${money(total)}:\n${lines.join('\n')}`;
  }

  private async recentMovementsReply(limitRaw: number): Promise<string> {
    const limit = Math.min(10, Math.max(1, Number(limitRaw) || 5));
    const txns = await this.financeService.findAll();
    if (txns.length === 0) return 'Todavía no hay movimientos registrados.';
    const lines = txns.slice(0, limit).map((t: any) => `• ${t.description}: ${t.type === 'income' ? '+' : '−'}${money(t.amount)} (${new Date(t.date).toLocaleDateString('es-AR')})`);
    return `Últimos movimientos:\n${lines.join('\n')}`;
  }

  private async financialSummaryReply(): Promise<string> {
    const [kpis, products] = await Promise.all([this.dashboardService.getKpis(), this.productsService.findAll()]);
    const stockValue = products.reduce((s: number, p: any) => s + Number(p.stock) * Number(p.pricePerGram), 0);
    const balance = Number(kpis.incomeAmount) - Number(kpis.expenseAmount);
    const debtLines = (kpis as any).debtsBySupplier?.map((d: any) => `${d.supplierName} ${money(d.pendingAmount)}`).join(' · ');
    return `Resumen financiero:\n• Ingresos: ${money(kpis.incomeAmount)} · Egresos: ${money(kpis.expenseAmount)} · Balance: ${money(balance)}\n• Deuda a proveedores pendiente: ${money((kpis as any).pendingDebtAmount || 0)}${debtLines ? ` (${debtLines})` : ''}\n• Stock: ${(kpis as any).totalStockGrams || 0} g valuado en ${money(stockValue)} si se vende todo al precio actual.`;
  }

  private knownEntityName(list: any[], message: string): string | null {
    const n = normalize(message);
    const found = list.find((x: any) => n.includes(normalize(x.name)));
    return found ? found.name : null;
  }

  // ------------------------------------------------------------- intents
  private isCancelIntent(message: string): boolean {
    return /\b(cancelar|cancela|cancel|olvidalo|dejalo|no quiero|borra eso)\b/.test(normalize(message));
  }

  private isConfirmIntent(message: string): boolean {
    const n = normalize(message);
    return /^(si|dale|ok|confirmo|confirma|confirmar|correcto|perfecto|acepto|ejecuta|ejecutalo)\b/.test(n) && n.length < 60;
  }

  private detectDispenseIntent(message: string): boolean {
    return /\b(dispens|vend|entreg)/.test(normalize(message));
  }

  private detectAddStockIntent(message: string): boolean {
    const n = normalize(message);
    return /(sumar|agreg|anad|reponer|sumale|agregale)/.test(n) && /stock/.test(n);
  }

  private detectCreateKind(message: string): OpKind | null {
    const n = normalize(message);
    const verb = /(crea|regist|agreg|carg|anot|dar de alta|nuevo|nueva)/.test(n);
    if (!verb) return null;
    if (/movimiento|ingreso|egreso/.test(n)) return 'createMovement';
    if (/producto/.test(n)) return 'createProduct';
    if (/paciente/.test(n)) return 'createPatient';
    if (/proveedor/.test(n)) return 'createSupplier';
    return null;
  }

  private detectMovementType(message: string): 'income' | 'expense' | null {
    const n = normalize(message);
    if (/\bingreso\b|donacion|vendi|venta|cobre|cobranza/.test(n)) return 'income';
    if (/\begreso\b|gaste|gasto|pague|pago a|alquiler/.test(n)) return 'expense';
    return null;
  }

  // ------------------------------------------------------------- extracción
  private async applyRuleExtraction(message: string, pending: PendingOp, onlyMissing: boolean) {
    const text = spokenToDigits(message);
    switch (pending.kind) {
      case 'createProduct': this.extractProduct(text, pending, onlyMissing); break;
      case 'createPatient': this.extractPatient(text, pending, onlyMissing); break;
      case 'createSupplier': this.extractSupplier(text, pending, onlyMissing); break;
      case 'createMovement': await this.extractMovement(text, pending, onlyMissing); break;
      case 'addStock': await this.extractAddStock(text, pending, onlyMissing); break;
    }
    // El campo que el asistente preguntó se completa con la respuesta completa del usuario.
    if (pending.awaitingField) {
      const field = pending.awaitingField;
      const d = pending.data;
      const unresolvedRef =
        (field === 'productName' && !!d.productName && !d.productId && (pending.kind === 'createMovement' || pending.kind === 'addStock')) ||
        (field === 'patientName' && !!d.patientName && !d.patientId && pending.kind === 'createMovement');
      const stillMissing = this.missingFor(pending).includes(field) || unresolvedRef;
      if (stillMissing) this.assignWholeMessage(message, pending, field);
    }
  }

  private assignWholeMessage(message: string, pending: PendingOp, field: string) {
    const clean = String(message || '').trim().replace(/^(se llama|llamado|llamada|es|por|concepto:?)\s+/i, '');
    const text = String(clean).replace(/[.;]+$/, '').trim();
    if (!text) return;
    const blacklist = ['nuevo', 'nueva', 'producto', 'paciente', 'proveedor', 'movimiento', 'un producto', 'una paciente', 'un proveedor'];
    if (blacklist.includes(normalize(text))) return;
    if (/^(quiero|necesito|creá|crear|registra|registrar|agregá|agregar|cargá|cargar)\b/i.test(text)) return;

    const d = pending.data;
    const setString = (key: string, value: string) => { if (value) d[key] = value.slice(0, 120); };
    const setNumber = (key: string, value: string) => {
      const n = parseNumber(spokenToDigits(value));
      if (n !== null && Number.isFinite(n) && n >= 0) d[key] = n;
    };

    switch (pending.kind) {
      case 'createProduct':
        if (field === 'name') setString('name', text);
        else if (field === 'stock') setNumber('stock', text);
        else if (field === 'pricePerGram') setNumber('pricePerGram', text);
        break;
      case 'createPatient':
        if (field === 'name') setString('name', text);
        break;
      case 'createSupplier':
        if (field === 'name') setString('name', text);
        else if (field === 'contact') setString('contact', text);
        else if (field === 'notes') setString('notes', text);
        break;
      case 'addStock':
        if (field === 'productName') { d.productName = text.slice(0, 120); delete d.productId; delete d.productStock; }
        else if (field === 'amount') setNumber('amount', text);
        break;
      case 'createMovement':
        if (field === 'type') { const t = this.detectMovementType(text); if (t) d.type = t; }
        else if (field === 'amount') setNumber('amount', text);
        else if (field === 'description') setString('description', text);
        else if (field === 'productName') { d.productName = text.slice(0, 120); delete d.productId; }
        else if (field === 'patientName') { d.patientName = text.slice(0, 120); delete d.patientId; }
        break;
    }
  }

  private cleanName(raw: string): string {
    return String(raw || '')
      .split(/\s+(?:con|precio|stock|cuesta|valen?|gramos?|unidades|pesos)\b/i)[0]
      .split(/[$\d]/)[0]
      .replace(/[.,;]+$/, '')
      .trim()
      .slice(0, 80);
  }

  private matchName(text: string, patterns: RegExp[]): string | null {
    for (const re of patterns) {
      const m = text.match(re);
      const name = m ? this.cleanName(m[1]) : '';
      if (name && !/^(nuevo|nueva|un|una|el|la|los|las)$/i.test(normalize(name))) return name;
    }
    return null;
  }

  private matchNumber(text: string, patterns: RegExp[]): number | null {
    for (const re of patterns) {
      const m = text.match(re);
      if (m) {
        const n = parseNumber(m[1]);
        if (n !== null && Number.isFinite(n) && n >= 0) return n;
      }
    }
    return null;
  }

  private extractProduct(text: string, pending: PendingOp, onlyMissing: boolean) {
    const d = pending.data;
    const want = (k: string) => !onlyMissing || d[k] === undefined;
    if (want('pricePerGram')) {
      d.pricePerGram = this.matchNumber(text, [
        new RegExp(String.raw`precio(?:\s+de\s+venta)?(?:\s+por\s+gramo|\s+x\s+gramo|\s*/\s*g|\s+el\s+gramo)?\s*(?:es|:)?\s*\$?\s*${NUM}`, 'i'),
        new RegExp(String.raw`vend\w*\s+a\s*\$?\s*${NUM}`, 'i'),
        new RegExp(String.raw`${NUM}\s*(?:pesos\s*)?(?:por\s+gramo|el\s+gramo|/\s*g|x\s+gramo)`, 'i'),
        new RegExp(String.raw`cuesta\s*\$?\s*${NUM}`, 'i'),
      ]) ?? d.pricePerGram;
      if (d.pricePerGram === undefined) delete d.pricePerGram;
    }
    if (want('stock')) {
      d.stock = this.matchNumber(text, [
        new RegExp(String.raw`${NUM}\s*(?:gramos|g)\b`, 'i'),
        new RegExp(String.raw`(?:stock(?:\s+inicial)?|cantidad|unidades|tenemos|hay)\s*(?:inicial)?\s*(?:es|:|de)?\s*\$?\s*${NUM}`, 'i'),
      ]) ?? d.stock;
      if (d.stock === undefined) delete d.stock;
    }
    if (want('name')) {
      const name = this.matchName(text, [
        /llamad[oa]s?\s+([^.,;]+)/i,
        /se llama\s+([^.,;]+)/i,
        /nombre\s*(?:es|:)?\s*([^.,;]+)/i,
        /producto\s+(?!nuevo|nueva|llamad)([^.,;]+)/i,
      ]);
      if (name) d.name = name;
    }
  }

  private extractPatient(text: string, pending: PendingOp, onlyMissing: boolean) {
    const d = pending.data;
    if (onlyMissing && d.name !== undefined) return;
    const name = this.matchName(text, [
      /llamad[oa]s?\s+([^.,;]+)/i,
      /se llama\s+([^.,;]+)/i,
      /nombre\s*(?:es|:)?\s*([^.,;]+)/i,
      /paciente\s+(?!nuevo|nueva)([^.,;]+)/i,
    ]);
    if (name) d.name = name;
  }

  private extractSupplier(text: string, pending: PendingOp, onlyMissing: boolean) {
    const d = pending.data;
    const want = (k: string) => !onlyMissing || d[k] === undefined;
    if (want('name')) {
      const name = this.matchName(text, [
        /llamad[oa]s?\s+([^.,;]+)/i,
        /se llama\s+([^.,;]+)/i,
        /nombre\s*(?:es|:)?\s*([^.,;]+)/i,
        /proveedor\s+(?!nuevo|nueva)([^.,;]+)/i,
      ]);
      if (name) d.name = name;
    }
    if (want('contact')) {
      const email = text.match(/[\w.-]+@[\w.-]+\.\w+/i)?.[0];
      const phone = text.match(/\+?\d[\d\s\-()]{5,}\d/)?.[0]?.trim();
      if (email) d.contact = email;
      else if (phone && /\d{6,}/.test(phone.replace(/\D/g, ''))) d.contact = phone;
    }
    if (want('notes')) {
      const notes = text.match(/nota(?:s)?\s*(?:es|:)?\s*([^.,;]+)/i)?.[1]?.trim();
      if (notes) d.notes = notes.slice(0, 200);
    }
  }

  private async extractAddStock(text: string, pending: PendingOp, onlyMissing: boolean) {
    const d = pending.data;
    const want = (k: string) => !onlyMissing || d[k] === undefined;
    if (want('amount')) {
      const amount = this.matchNumber(text, [
        new RegExp(String.raw`${NUM}\s*(?:gramos|g)\b`, 'i'),
        new RegExp(String.raw`(?:sumar|agregar|stock)\s*(?:de\s*)?\$?\s*${NUM}`, 'i'),
      ]);
      if (amount !== null) d.amount = amount;
    }
    if (want('productName')) {
      const products = await this.productsService.findAll().catch(() => []);
      const known = this.knownEntityName(products, text);
      const fromPattern = known || this.matchName(text, [/stock\s+(?:de\s+|a\s+|del\s+)?([^.,;]+)/i, /producto\s+(?!nuevo|nueva)([^.,;]+)/i]);
      if (fromPattern && normalize(fromPattern) !== normalize(text)) {
        if (normalize(fromPattern) !== normalize(d.productName || '')) { delete d.productId; delete d.productStock; }
        d.productName = fromPattern;
      }
    }
  }

  private async extractMovement(text: string, pending: PendingOp, onlyMissing: boolean) {
    const d = pending.data;
    const want = (k: string) => !onlyMissing || d[k] === undefined;

    if (want('type')) {
      const t = this.detectMovementType(text);
      if (t) d.type = t;
    }
    if (want('paymentMethod')) {
      if (/transferencia|transferi/.test(normalize(text))) d.paymentMethod = 'transfer';
      else if (/efectivo/.test(normalize(text))) d.paymentMethod = 'cash';
    }

    let grams: number | null = null;
    if (want('grams')) {
      grams = this.matchNumber(text, [new RegExp(String.raw`${NUM}\s*(?:gramos|g)\b`, 'i')]);
      if (grams !== null) d.grams = grams;
    }

    if (want('amount')) {
      const withoutGrams = grams !== null ? text.replace(new RegExp(String.raw`${NUM}\s*(?:gramos|g)\b`, 'i'), ' ') : text;
      const amount = this.matchNumber(withoutGrams, [
        new RegExp(String.raw`(?:monto|importe)\s*(?:es|:)?\s*\$?\s*${NUM}`, 'i'),
        new RegExp(String.raw`\$\s*${NUM}`, 'i'),
        new RegExp(String.raw`${NUM}\s*(?:pesos|ars)\b`, 'i'),
      ]);
      if (amount !== null) d.amount = amount;
    }

    if (want('date') || !d.date) {
      const n = normalize(text);
      if (/\bhoy\b/.test(n)) d.date = new Date().toISOString().slice(0, 10);
      else if (/\bayer\b/.test(n)) d.date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      else {
        const iso = text.match(/\d{4}-\d{2}-\d{2}/)?.[0];
        const dmy = text.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
        if (iso) d.date = iso;
        else if (dmy) {
          const year = dmy[3] ? (dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]) : String(new Date().getFullYear());
          d.date = `${year}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
        }
      }
    }

    if (want('productName')) {
      const products = await this.productsService.findAll().catch(() => []);
      const known = this.knownEntityName(products, text);
      const fromPattern = known || this.matchName(text, [/producto\s+(?!nuevo|nueva)([^.,;]+)/i]);
      if (fromPattern && normalize(fromPattern) !== normalize(text)) {
        if (normalize(fromPattern) !== normalize(d.productName || '')) delete d.productId;
        d.productName = fromPattern;
      }
    }
    if (want('patientName')) {
      const patients = await this.patientsService.findAll().catch(() => []);
      const known = this.knownEntityName(patients, text);
      const fromPattern = known || this.matchName(text, [/(?:paciente|cliente)\s+(?!nuevo|nueva)([^.,;]+)/i]);
      if (fromPattern && normalize(fromPattern) !== normalize(text)) {
        if (normalize(fromPattern) !== normalize(d.patientName || '')) delete d.patientId;
        d.patientName = fromPattern;
      }
    }
    if (want('description')) {
      const desc = text.match(/(?:concepto|descripcion|por)\s*(?:es|:)?\s*([^.,;]{2,})/i)?.[1]?.trim();
      if (desc && !/^\d+\s/.test(desc)) d.description = desc.slice(0, 200);
    }
  }

  // ------------------------------------------------------------- OpenAI merge
  private mergeSanitized(pending: PendingOp, args: Record<string, any>, onlyMissing: boolean) {
    if (!args || typeof args !== 'object') return;
    const aliases: Record<string, string[]> = {
      name: ['name', 'nombre'],
      stock: ['stock', 'initialStock', 'cantidad', 'unidades'],
      pricePerGram: ['pricePerGram', 'precio', 'precioVenta', 'salePrice', 'price'],
      contact: ['contact', 'telefono', 'phone', 'email'],
      notes: ['notes', 'notas'],
      type: ['type', 'tipo'],
      amount: ['amount', 'monto', 'importe'],
      description: ['description', 'descripcion', 'concepto'],
      paymentMethod: ['paymentMethod', 'metodoPago', 'medioDePago'],
      grams: ['grams', 'gramos', 'cantidadGramos', 'quantity'],
      productName: ['productName', 'producto'],
      patientName: ['patientName', 'paciente', 'cliente'],
      date: ['date', 'fecha'],
    };
    const strKeys = ['name', 'contact', 'notes', 'description', 'productName', 'patientName'];
    const numKeys = ['stock', 'pricePerGram', 'amount', 'grams'];

    for (const [canonical, keys] of Object.entries(aliases)) {
      if (onlyMissing && pending.data[canonical] !== undefined) continue;
      let raw: any;
      for (const k of keys) if (args[k] !== undefined && args[k] !== null && args[k] !== '') { raw = args[k]; break; }
      if (raw === undefined) continue;

      if (strKeys.includes(canonical)) {
        const value = String(raw).trim().slice(0, canonical === 'description' || canonical === 'notes' ? 200 : 120);
        if (!value) continue;
        if (canonical === 'productName' && normalize(value) !== normalize(pending.data.productName || '')) delete pending.data.productId;
        if (canonical === 'patientName' && normalize(value) !== normalize(pending.data.patientName || '')) delete pending.data.patientId;
        pending.data[canonical] = value;
      } else if (numKeys.includes(canonical)) {
        const n = typeof raw === 'number' ? raw : parseNumber(String(raw));
        if (n !== null && Number.isFinite(n) && n >= 0) pending.data[canonical] = n;
      } else if (canonical === 'type') {
        const v = normalize(String(raw));
        if (v === 'income' || v === 'ingreso') pending.data.type = 'income';
        else if (v === 'expense' || v === 'egreso') pending.data.type = 'expense';
      } else if (canonical === 'paymentMethod') {
        const v = normalize(String(raw));
        if (v === 'transfer' || v === 'transferencia') pending.data.paymentMethod = 'transfer';
        else if (v === 'cash' || v === 'efectivo') pending.data.paymentMethod = 'cash';
      } else if (canonical === 'date') {
        const s = String(raw).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) pending.data.date = s;
        else if (!Number.isNaN(new Date(s).getTime())) pending.data.date = new Date(s).toISOString().slice(0, 10);
      }
    }
  }
}
