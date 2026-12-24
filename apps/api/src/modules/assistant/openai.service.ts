import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const ASSISTANT_TOOLS = [
  {
    type: 'function',
    name: 'create_product',
    description: 'El usuario quiere crear un producto nuevo. Extraé los datos que haya dado: nombre, stock inicial en gramos y precio de venta por gramo.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string' },
        stock: { type: 'number', description: 'Stock inicial en gramos' },
        pricePerGram: { type: 'number', description: 'Precio de venta por gramo en ARS' },
      },
    },
  },
  {
    type: 'function',
    name: 'create_patient',
    description: 'El usuario quiere dar de alta un paciente nuevo. Extraé el nombre del paciente.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { name: { type: 'string' } },
    },
  },
  {
    type: 'function',
    name: 'create_supplier',
    description: 'El usuario quiere registrar un proveedor nuevo. Extraé nombre y, si los dio, contacto y notas.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string' },
        contact: { type: 'string' },
        notes: { type: 'string' },
      },
    },
  },
  {
    type: 'function',
    name: 'create_movement',
    description: 'El usuario quiere registrar un movimiento (ingreso o egreso). Extraé tipo, monto, medio de pago (cash=efectivo, transfer=transferencia), descripción/concepto, fecha ISO, y si los nombra: producto, cantidad en gramos y paciente (compra). No asumas el tipo si no surge claro del mensaje.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        type: { type: 'string', enum: ['income', 'expense'] },
        amount: { type: 'number' },
        description: { type: 'string' },
        paymentMethod: { type: 'string', enum: ['cash', 'transfer'] },
        grams: { type: 'number' },
        productName: { type: 'string' },
        patientName: { type: 'string' },
        date: { type: 'string', format: 'date' },
      },
    },
  },
  {
    type: 'function',
    name: 'get_stock',
    description: 'El usuario consulta stock de productos (puede pedir poco stock o un producto puntual).',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { productName: { type: 'string' } },
    },
  },
  {
    type: 'function',
    name: 'get_patients',
    description: 'El usuario consulta cuántos pacientes hay o quiere ver la lista de pacientes.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    type: 'function',
    name: 'get_suppliers',
    description: 'El usuario consulta proveedores o cuánto se debe (deuda a proveedores).',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    type: 'function',
    name: 'get_recent_movements',
    description: 'El usuario pide ver los últimos movimientos o el historial reciente.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { limit: { type: 'number' } },
    },
  },
  {
    type: 'function',
    name: 'get_financial_summary',
    description: 'El usuario pide un resumen financiero, balance, ingresos/egresos o cuánto dinero hay.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
  },
] as const;

const INSTRUCTIONS = [
  'Sos el Asistente de Katana, el asistente de una ONG de cannabis medicinal. Hablás en español rioplatense, simple y claro.',
  'Tu tarea es entender la intención del usuario y llamar a la herramienta adecuada con los datos EXACTOS que el usuario proporcionó. Nunca inventes valores, nombres ni montos.',
  'Los montos van como números puros en ARS (ej: "50 mil" -> 50000). Las cantidades de producto van en gramos. Las fechas van en formato ISO yyyy-mm-dd si el usuario las menciona.',
  'Si el usuario está completando una operación en curso, extraé solo los datos nuevos que aporta en este mensaje para esa misma operación.',
  'No confirmás operaciones: eso lo hace el sistema con el usuario. No digas que algo ya se creó.',
].join(' ');

@Injectable()
export class OpenAiService {
  constructor(private readonly config: ConfigService) {}

  get enabled(): boolean {
    return !!this.config.get<string>('OPENAI_API_KEY');
  }

  get model(): string {
    return this.config.get<string>('OPENAI_MODEL') || 'gpt-4o-mini';
  }

  get transcriptionModel(): string {
    return this.config.get<string>('OPENAI_TRANSCRIPTION_MODEL') || 'gpt-4o-mini-transcribe';
  }

  get maxTokens(): number {
    const n = Number(this.config.get<string>('OPENAI_MAX_TOKENS') || 1500);
    return Number.isFinite(n) && n > 0 ? n : 1500;
  }

  private headers() {
    return { Authorization: `Bearer ${this.config.get<string>('OPENAI_API_KEY')}` };
  }

  async transcribe(buffer: Buffer, filename: string, mimeType: string): Promise<string> {
    if (!this.enabled) {
      throw new ServiceUnavailableException('El asistente por voz no está configurado: falta OPENAI_API_KEY en el backend (apps/api/.env).');
    }
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('No se recibió audio. Grabá un mensaje e intentá de nuevo.');
    }

    const g: any = globalThis as any;
    const form = new g.FormData();
    form.append('file', new g.Blob([buffer], { type: mimeType || 'audio/webm' }), filename || 'audio.webm');
    form.append('model', this.transcriptionModel);
    form.append('language', 'es');

    let res: any;
    try {
      res = await g.fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: this.headers(), body: form });
    } catch {
      throw new ServiceUnavailableException('No se pudo contactar a OpenAI para transcribir el audio. Revisá la conexión e intentá de nuevo.');
    }

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ServiceUnavailableException(`OpenAI no pudo transcribir el audio (HTTP ${res.status}). Verificá OPENAI_TRANSCRIPTION_MODEL en el backend.`);
    }
    const text = String(data?.text || '').trim();
    if (!text) throw new BadRequestException('No se entendió el audio. Probá de nuevo, más cerca del micrófono.');
    return text;
  }

  async interpret(message: string, pendingContext?: any): Promise<{ toolName: string | null; args: Record<string, any>; text: string | null }> {
    if (!this.enabled) return { toolName: null, args: {}, text: null };

    const g: any = globalThis as any;
    const input = pendingContext
      ? `Operación en curso (contexto del sistema): ${JSON.stringify(pendingContext)}\nMensaje del usuario: ${message}`
      : `Mensaje del usuario: ${message}`;

    let res: any;
    try {
      res = await g.fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          instructions: INSTRUCTIONS,
          input,
          tools: ASSISTANT_TOOLS,
          parallel_tool_calls: false,
          max_output_tokens: this.maxTokens,
        }),
      });
    } catch {
      throw new ServiceUnavailableException('No se pudo contactar a OpenAI. Revisá la conexión e intentá de nuevo.');
    }

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ServiceUnavailableException(`OpenAI devolvió un error (HTTP ${res.status}). Verificá OPENAI_API_KEY y OPENAI_MODEL en el backend.`);
    }

    const output: any[] = Array.isArray(data?.output) ? data.output : [];
    const call = output.find((item) => item?.type === 'function_call');
    if (call) {
      let args: Record<string, any> = {};
      try { args = JSON.parse(String(call.arguments || '{}')); } catch { args = {}; }
      return { toolName: String(call.name || ''), args, text: null };
    }

    const text = typeof data?.output_text === 'string' && data.output_text.trim()
      ? data.output_text.trim()
      : output.flatMap((item: any) => (Array.isArray(item?.content) ? item.content : []))
          .map((c: any) => String(c?.text || '')).join('').trim() || null;
    return { toolName: null, args: {}, text };
  }
}
