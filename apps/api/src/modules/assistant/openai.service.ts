import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';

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
    description: 'El usuario quiere registrar un movimiento (ingreso o egreso). Extraé tipo, monto, medio de pago (cash=efectivo, transfer=transferencia), descripción/concepto, fecha ISO, y si los nombra: producto, cantidad en gramos y paciente. Regla fija: si el usuario dice dispensar, vender, entregar o dar un producto, es un INGRESO (type income) y el monto lo calcula el sistema como gramos × precio por gramo del producto; los egresos solo van cuando el usuario los especifica.',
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
    name: 'add_stock',
    description: 'El usuario quiere SUMAR stock (gramos) a un producto existente. Extraé el nombre del producto y la cantidad en gramos a sumar.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        productName: { type: 'string' },
        amount: { type: 'number', description: 'Gramos a sumar al stock actual' },
      },
    },
  },
  {
    type: 'function',
    name: 'search_patients',
    description: 'Busca pacientes existentes por nombre o nombre similar (para seleccionar uno de los cargados, ej. al dispensar un producto). Pasá el texto tal cual lo dijo el usuario.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { query: { type: 'string' } },
    },
  },
  {
    type: 'function',
    name: 'search_products',
    description: 'Busca productos existentes por nombre o nombre similar (para seleccionar uno de los cargados, ej. al dispensar). Pasá el texto tal cual lo dijo el usuario.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { query: { type: 'string' } },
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
  'DISPENSAR/VENDER/ENTREGAR un producto siempre es un ingreso (create_movement con type income, grams, productName y patientName). El egreso solo va si el usuario lo especifica. Cuando el paciente o producto se mencionan con un nombre parcial, usá search_patients/search_products para encontrar al cargado en el sistema.',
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

  private async uploadToOpenAi(buffer: Buffer, filename: string, mimeType: string): Promise<{ ok: true; text: string } | { ok: false; status: number; detail: string }> {
    const g: any = globalThis as any;
    const form = new g.FormData();
    form.append('file', new g.Blob([buffer], { type: mimeType || 'audio/webm' }), filename || 'audio.webm');
    form.append('model', this.transcriptionModel);
    form.append('language', 'es');

    let res: any;
    try {
      res = await g.fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: this.headers(), body: form });
    } catch {
      return { ok: false, status: 0, detail: 'No se pudo contactar a OpenAI.' };
    }
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, status: res.status, detail: data?.error?.message ? String(data.error.message).slice(0, 180) : '' };
    }
    return { ok: true, text: String(data?.text || '').trim() };
  }

  /** Transcodifica cualquier audio a WAV (16 kHz mono) con ffmpeg, si está disponible. */
  private async transcodeToWav(buffer: Buffer): Promise<Buffer | null> {
    return new Promise((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = (value: Buffer | null) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(value);
      };
      try {
        const child = spawn('ffmpeg', ['-v', 'error', '-y', '-i', 'pipe:0', '-f', 'wav', '-ac', '1', '-ar', '16000', 'pipe:1'], {
          stdio: ['pipe', 'pipe', 'ignore'],
        });
        timer = setTimeout(() => {
          try { child.kill('SIGKILL'); } catch { /* noop */ }
          done(null);
        }, 20000);
        const chunks: Buffer[] = [];
        child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
        child.on('error', () => done(null));
        child.on('close', (code) => done(code === 0 && chunks.length > 0 ? Buffer.concat(chunks) : null));
        child.stdin.on('error', () => undefined);
        child.stdin.end(buffer);
      } catch {
        done(null);
      }
    });
  }

  async transcribe(buffer: Buffer, filename: string, mimeType: string): Promise<string> {
    if (!this.enabled) {
      throw new ServiceUnavailableException('El asistente por voz no está configurado: falta OPENAI_API_KEY en el backend (apps/api/.env).');
    }
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('No se recibió audio. Grabá un mensaje e intentá de nuevo.');
    }

    let result = await this.uploadToOpenAi(buffer, filename, mimeType);

    // Algunos contenedores de navegador (WebM sin duración, etc.) son rechazados:
    // se transcodifica a WAV con ffmpeg y se reintenta una sola vez.
    const alreadyWav = /wav/i.test(mimeType || '') || /\.wav$/i.test(filename || '');
    if (!result.ok && !alreadyWav) {
      const wav = await this.transcodeToWav(buffer);
      if (wav) {
        const retry = await this.uploadToOpenAi(wav, 'audio.wav', 'audio/wav');
        result = retry.ok ? retry : { ...retry, detail: retry.detail || result.detail };
      }
    }

    if (!result.ok) {
      const { status, detail } = result;
      if (status === 400 || status === 413 || status === 422) {
        throw new BadRequestException(detail ? `OpenAI rechazó el audio (HTTP ${status}): ${detail}` : 'OpenAI rechazó el audio. Probá grabando de nuevo, más cerca del micrófono.');
      }
      throw new ServiceUnavailableException(`OpenAI no pudo transcribir el audio (HTTP ${status}, modelo ${this.transcriptionModel})${detail ? `: ${detail}` : ''}. Verificá OPENAI_TRANSCRIPTION_MODEL en el backend.`);
    }
    if (!result.text) throw new BadRequestException('No se entendió el audio. Probá de nuevo, más cerca del micrófono.');
    return result.text;
  }

  async interpret(
    message: string,
    pendingContext?: any,
    history?: Array<{ role: 'user' | 'assistant'; content: string }>,
  ): Promise<{ toolName: string | null; args: Record<string, any>; text: string | null }> {
    if (!this.enabled) return { toolName: null, args: {}, text: null };

    const g: any = globalThis as any;

    // Contexto de operación pendiente (lo que el backend ya tiene confirmado/colectado).
    const pendingNote = pendingContext
      ? `Contexto del sistema (operación en curso, NO confirmada): ${JSON.stringify(pendingContext)}`
      : null;

    // Historial reciente de la conversación (últimos turnos) + mensaje actual.
    // Se envía como mensajes para que el modelo entienda de qué venimos hablando.
    const turns = (history || [])
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim())
      .slice(-20)
      .map((m) => ({ role: m.role, content: String(m.content).slice(0, 800) }));

    // Asegurar que el mensaje actual esté presente (por si el caller no lo incluyó).
    if (turns.length === 0 || turns[turns.length - 1].role !== 'user' || turns[turns.length - 1].content !== String(message).slice(0, 800)) {
      // si ya está, no duplicar; si no, agregar
      const last = turns[turns.length - 1];
      if (!(last && last.role === 'user' && last.content === String(message).slice(0, 800))) {
        turns.push({ role: 'user' as const, content: String(message).slice(0, 800) });
      }
    }

    const input: any[] = [];
    if (pendingNote) {
      input.push({ role: 'user', content: `[SISTEMA] ${pendingNote}` });
      input.push({ role: 'assistant', content: 'Entendido, tengo ese contexto de la operación en curso.' });
    }
    for (const t of turns) input.push({ role: t.role, content: t.content });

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
