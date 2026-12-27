import { useEffect, useId, useRef, useState } from "react";
import { api, API_BASE } from "../src/lib/api";

interface Msg { role: "user" | "assistant"; text: string; }
interface RecordItem extends Msg { ts: number; }
interface PendingInfo { kind: string; status: string; data: Record<string, any>; missing: string[]; }
interface ChatResponse { reply: string; state?: string; pending?: PendingInfo | null; }

const SUGGESTIONS = ["Quiero registrar un producto nuevo", "¿Cuántos pacientes tenemos registrados?", "Mostrame los últimos movimientos", "¿Cuánto stock hay?", "Resumen de finanzas"];
const HISTORY_KEY = "katana-chat-history-v1";
const HISTORY_MS = 24 * 60 * 60 * 1000;

const KIND_LABEL: Record<string, string> = {
  createProduct: "producto",
  createPatient: "paciente",
  createSupplier: "proveedor",
  createMovement: "movimiento",
};

const STATE_LABEL: Record<string, string> = {
  idle: "En espera",
  recording: "Grabando",
  transcribing: "Transcribiendo…",
  thinking: "Pensando…",
  waiting_for_information: "Esperando información",
  waiting_for_confirmation: "Esperando confirmación",
  executing: "Ejecutando…",
  success: "Listo",
  error: "Error",
};

const STATE_CLS: Record<string, string> = {
  idle: "bg-slate-100 text-slate-600",
  recording: "bg-red-100 text-red-700",
  transcribing: "bg-amber-100 text-amber-800",
  thinking: "bg-amber-100 text-amber-800",
  waiting_for_information: "bg-sky-100 text-sky-800",
  waiting_for_confirmation: "bg-violet-100 text-violet-800",
  executing: "bg-amber-100 text-amber-800",
  success: "bg-emerald-100 text-emerald-800",
  error: "bg-red-100 text-red-700",
};

const katanaLog = (...args: any[]) => console.log("[Katana]", ...args);

function getSessionId(): string {
  try {
    let id = sessionStorage.getItem("katana-session-id");
    if (!id) {
      id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem("katana-session-id", id);
    }
    return id;
  } catch {
    return "default";
  }
}

function loadHistory(): RecordItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - HISTORY_MS;
    const fresh = parsed.filter((r: any) => r && typeof r.ts === "number" && r.ts > cutoff && (r.role === "user" || r.role === "assistant") && typeof r.text === "string");
    if (fresh.length !== parsed.length) localStorage.setItem(HISTORY_KEY, JSON.stringify(fresh));
    return fresh;
  } catch {
    return [];
  }
}

function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i)); };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return buffer;
}

async function blobToWav(blob: Blob): Promise<{ blob: Blob; duration: number }> {
  const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const audioBuffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    const targetRate = 16000;
    const monoLen = Math.max(1, Math.ceil(audioBuffer.duration * targetRate));
    const out = new Float32Array(monoLen);
    const channels = audioBuffer.numberOfChannels;
    const ratio = audioBuffer.sampleRate / targetRate;
    for (let i = 0; i < monoLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      let sum = 0;
      for (let ch = 0; ch < channels; ch++) {
        const data = audioBuffer.getChannelData(ch);
        const a = data[Math.min(idx, data.length - 1)] || 0;
        const b = data[Math.min(idx + 1, data.length - 1)] || 0;
        sum += a + (b - a) * frac;
      }
      out[i] = sum / channels;
    }
    return { blob: new Blob([encodeWav(out, targetRate)], { type: "audio/wav" }), duration: audioBuffer.duration };
  } finally {
    try { await ctx.close(); } catch { /* noop */ }
  }
}

function KatanaAvatar({ className = "h-36 w-36" }: { className?: string }) {
  const gid = useId().replace(/[:]/g, "");
  return (
    <svg viewBox="0 0 200 200" className={className} role="img" aria-label="Asistente de Katana">
      <defs>
        <linearGradient id={`kat-${gid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#5eead4" />
          <stop offset="55%" stopColor="#2dd4bf" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="96" fill="#ffffff" />
      <circle cx="100" cy="100" r="95" fill="none" stroke="#e2e8f0" strokeWidth="1.5" />
      <line x1="100" y1="58" x2="100" y2="42" stroke="#2dd4bf" strokeWidth="4" strokeLinecap="round" />
      <circle cx="100" cy="38" r="6" fill="#34d399" />
      <rect x="52" y="58" width="96" height="66" rx="30" fill={`url(#kat-${gid})`} />
      <rect x="64" y="76" width="72" height="36" rx="18" fill="#0f172a" />
      <circle cx="86" cy="94" r="7" fill="#ffffff" />
      <circle cx="114" cy="94" r="7" fill="#ffffff" />
      <circle cx="86" cy="94" r="3" fill="#0f172a" />
      <circle cx="114" cy="94" r="3" fill="#0f172a" />
      <path d="M92 104 q8 6 16 0" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
      <path d="M74 142 q26 -12 52 0 l7 26 q-33 12 -66 0 z" fill={`url(#kat-${gid})`} />
      <path d="M70 140 q-22 4 -26 16 q14 10 28 2" fill="#34d399" />
      <rect x="126" y="142" width="14" height="24" rx="7" fill="#0ea5e9" opacity="0.85" />
      <circle cx="66" cy="72" r="5" fill="#ffffff" opacity="0.75" />
    </svg>
  );
}

export default function AssistantChat() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [serverState, setServerState] = useState("idle");
  const [pending, setPending] = useState<PendingInfo | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [textMode, setTextMode] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<any>(null);
  const secondsRef = useRef(0);

  // Restaurar historial de las últimas 24 hs al montar.
  useEffect(() => {
    const fresh = loadHistory();
    setRecords(fresh);
    setMessages(fresh.map(({ role, text }) => ({ role, text })));
    katanaLog("historial restaurado:", fresh.length, "mensaje(s) de las últimas 24 hs");
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading, pending, recording, transcribing, historyOpen]);

  useEffect(() => () => {
    try { if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop(); } catch { /* noop */ }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  const persist = (next: RecordItem[]) => {
    const cutoff = Date.now() - HISTORY_MS;
    const fresh = next.filter((r) => r.ts > cutoff);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(fresh)); } catch { /* noop */ }
    return fresh;
  };

  const addMessage = (role: Msg["role"], text: string) => {
    const item: RecordItem = { role, text, ts: Date.now() };
    setMessages((m) => [...m, { role, text }]);
    setRecords((prev) => persist([...prev, item]));
  };

  const appendAssistant = (text: string) => addMessage("assistant", text);

  const applyResponse = (res: ChatResponse) => {
    appendAssistant(res.reply);
    setPending(res.pending || null);
    setServerState(res.state || "idle");
  };

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || loading || executing) return;
    addMessage("user", text);
    setInput("");
    setLoading(true);
    setServerState("thinking");
    katanaLog("→ POST /api/assistant/chat", { sessionId: getSessionId(), message: text });
    try {
      const res = await api.post<ChatResponse>("/api/assistant/chat", { message: text, sessionId: getSessionId() });
      katanaLog("← chat respuesta:", { state: res.state, pending: res.pending ? { kind: res.pending.kind, status: res.pending.status, missing: res.pending.missing } : null, reply: String(res.reply || "").slice(0, 200) });
      applyResponse(res);
    } catch (e: any) {
      console.error("[Katana] chat error:", e);
      setServerState("error");
      appendAssistant(e.message || "No pude enviar tu mensaje. Probá de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  const confirmPending = async () => {
    if (executing) return;
    setExecuting(true);
    setServerState("executing");
    katanaLog("→ POST /api/assistant/confirm", { sessionId: getSessionId(), pending: pending ? { kind: pending.kind, data: pending.data } : null });
    try {
      const res = await api.post<ChatResponse>("/api/assistant/confirm", { sessionId: getSessionId() });
      katanaLog("← confirm respuesta:", { state: res.state, reply: String(res.reply || "").slice(0, 200) });
      applyResponse(res);
    } catch (e: any) {
      console.error("[Katana] confirm error:", e);
      setServerState("error");
      appendAssistant(e.message || "No se pudo confirmar la operación.");
    } finally {
      setExecuting(false);
    }
  };

  const cancelPending = async () => {
    if (executing) return;
    setExecuting(true);
    katanaLog("→ POST /api/assistant/cancel", { sessionId: getSessionId() });
    try {
      const res = await api.post<ChatResponse>("/api/assistant/cancel", { sessionId: getSessionId() });
      katanaLog("← cancel respuesta:", { state: res.state, reply: String(res.reply || "").slice(0, 200) });
      applyResponse(res);
    } catch (e: any) {
      console.error("[Katana] cancel error:", e);
      setServerState("error");
      appendAssistant(e.message || "No se pudo cancelar la operación.");
    } finally {
      setExecuting(false);
    }
  };

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  };

  const stopRecording = () => {
    try {
      if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
      else stopTracks();
    } catch { stopTracks(); }
  };

  const handleRecordingStopped = async () => {
    stopTracks();
    setRecording(false);
    setSeconds(0);
    secondsRef.current = 0;
    const mimeType = recorderRef.current?.mimeType || "audio/webm";
    const blob = new Blob(chunksRef.current, { type: mimeType });
    chunksRef.current = [];
    recorderRef.current = null;
    katanaLog("grabación detenida:", { mimeType, size: blob.size });
    if (!blob.size) {
      setServerState("error");
      appendAssistant("No se grabó audio. Tocá el botón Hablar, hablá y volvé a tocar para enviar.");
      return;
    }
    setTranscribing(true);
    setServerState("transcribing");
    try {
      // Convertir a WAV en el navegador: formato universal que OpenAI acepta siempre,
      // sin depender del contenedor WebM/MP4 que genere cada navegador.
      let uploadBlob: Blob = blob;
      let uploadName = `audio.${mimeType.includes("mp4") ? "mp4" : mimeType.includes("ogg") ? "ogg" : "webm"}`;
      try {
        const converted = await blobToWav(blob);
        katanaLog("conversión a WAV ok:", { duration: Number(converted.duration.toFixed(2)), wavSize: converted.blob.size });
        if (converted.duration < 0.4) {
          setTranscribing(false);
          setServerState("error");
          appendAssistant("La grabación fue demasiado corta. Tocá Hablar, esperá un segundo, hablás y enviás.");
          return;
        }
        uploadBlob = converted.blob;
        uploadName = "audio.wav";
      } catch (convErr) {
        // Si no se pudo convertir, se sube la grabación original (el backend reintenta transcodificando).
        console.warn("[Katana] no se pudo convertir a WAV en el navegador, subo el original:", convErr);
      }
      katanaLog("→ POST /api/assistant/transcribe", { file: uploadName, type: uploadBlob.type, size: uploadBlob.size });
      const form = new FormData();
      form.append("audio", uploadBlob, uploadName);
      const token = localStorage.getItem("accessToken");
      const resp = await fetch(`${API_BASE}/api/assistant/transcribe`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data: any = await resp.json().catch(() => ({}));
      katanaLog("← transcribe respuesta:", { status: resp.status, ok: resp.ok, text: String(data?.text || data?.message || "").slice(0, 200) });
      if (!resp.ok) throw new Error(data?.message || "No se pudo transcribir el audio.");
      setTranscribing(false);
      await send(String(data.text || ""));
    } catch (e: any) {
      console.error("[Katana] transcribe error:", e);
      setTranscribing(false);
      setServerState("error");
      appendAssistant(e.message || "No se pudo transcribir el audio.");
    }
  };

  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setServerState("error");
        appendAssistant("Este navegador/contexto no permite usar el micrófono. Para grabar, la app tiene que abrirse en HTTPS (o localhost).");
        return;
      }
      // Permiso de micrófono: el navegador lo pide la primera vez; si ya está concedido no vuelve a preguntar.
      let permState: string | null = null;
      try {
        const p = await (navigator as any).permissions?.query({ name: "microphone" });
        permState = p?.state || null;
      } catch { /* Permissions API no disponible en este navegador */ }
      if (permState === "denied") {
        setServerState("error");
        appendAssistant("El permiso de micrófono está bloqueado. Habilitalo en la configuración del navegador/sitio y volvé a intentar.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", ""];
      const mimeType = candidates.find((m) => !m || (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m))) || "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorderRef.current = recorder;
      recorder.ondataavailable = (e) => { if (e.data?.size) chunksRef.current.push(e.data); };
      recorder.onstop = () => { void handleRecordingStopped(); };
      recorder.onerror = (e: any) => {
        console.error("[Katana] recorder error:", e?.error || e);
        stopTracks();
        setRecording(false);
        setServerState("error");
        appendAssistant("Hubo un error con el micrófono. Probá de nuevo.");
      };
      recorder.start();
      katanaLog("grabando con mimeType:", recorder.mimeType || mimeType || "(default del navegador)");
      setRecording(true);
      setServerState("recording");
      secondsRef.current = 0;
      setSeconds(0);
      timerRef.current = setInterval(() => {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
        if (secondsRef.current >= 60) {
          try { recorderRef.current?.stop(); } catch { /* noop */ }
        }
      }, 1000);
    } catch (e: any) {
      console.error("[Katana] getUserMedia error:", e);
      setServerState("error");
      const denied = e?.name === "NotAllowedError" || e?.name === "PermissionDeniedError";
      appendAssistant(denied
        ? "Necesito permiso para usar el micrófono. Aceptalo para poder grabar (solo se pide la primera vez)."
        : "No pude acceder al micrófono. Revisá el permiso del navegador y volvé a intentarlo.");
    }
  };

  const toggleRecording = () => {
    if (recording) stopRecording();
    else if (!transcribing && !loading && !executing) void startRecording();
  };

  const openHistory = () => {
    const fresh = loadHistory();
    setRecords(fresh);
    setHistoryOpen(true);
  };

  const clearHistory = () => {
    try { localStorage.removeItem(HISTORY_KEY); } catch { /* noop */ }
    setRecords([]);
    setMessages([]);
  };

  const displayState = recording ? "recording" : transcribing ? "transcribing" : loading ? "thinking" : executing ? "executing" : serverState;
  const busy = loading || executing || transcribing;

  const sideBtn = "flex w-16 flex-col items-center gap-1 text-slate-500 transition active:scale-95";
  const sideCircle = "flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm";

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-white">
      <div className="flex shrink-0 items-center justify-center gap-2 px-4 pt-3">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${STATE_CLS[displayState] || STATE_CLS.idle}`}>
          <span className={`h-2 w-2 rounded-full bg-current ${recording ? "animate-pulse" : ""}`} />
          {STATE_LABEL[displayState] || displayState}
          {recording && <span className="font-semibold">0:{String(seconds).padStart(2, "0")}</span>}
        </span>
        {pending && (
          <span className="truncate text-[11px] text-slate-400">
            {KIND_LABEL[pending.kind] || pending.kind}
            {pending.status === "collecting" && pending.missing.length > 0 ? ` · falta: ${pending.missing.join(", ")}` : ""}
          </span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <div className="mx-auto w-full max-w-xl">
          {messages.length === 0 && (
            <div className="pt-4 text-center">
              <div className="flex justify-center">
                <KatanaAvatar />
              </div>
              <div className="mx-auto mt-4 max-w-sm rounded-2xl bg-white px-5 py-4 text-center shadow-md ring-1 ring-slate-100">
                <p className="text-[15px] leading-relaxed text-slate-800">Hola, soy <b>Katana</b>, tu asistente virtual. ¿En qué te ayudo?</p>
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-full border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm active:scale-95 transition">{s}</button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] whitespace-pre-line rounded-3xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "rounded-br-md bg-emerald-700 text-white" : "rounded-bl-md bg-slate-100 text-slate-800"}`}>{m.text}</div>
              </div>
            ))}
          </div>

          {loading && <div className="mt-3 flex justify-start"><div className="rounded-3xl rounded-bl-md bg-slate-100 px-4 py-3 text-sm text-slate-500">Pensando…</div></div>}
          {transcribing && <div className="mt-3 flex justify-start"><div className="rounded-3xl rounded-bl-md bg-amber-100 px-4 py-3 text-sm text-amber-800">Transcribiendo tu audio…</div></div>}
          {recording && (
            <div className="mt-3 flex items-center justify-center gap-1.5 py-1" aria-label="Grabando">
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} className="h-5 w-1.5 animate-pulse rounded-full bg-red-400" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {pending?.status === "awaiting_confirmation" && (
        <div className="shrink-0 border-t border-violet-100 bg-violet-50 px-4 py-2.5">
          <div className="mx-auto flex w-full max-w-xl gap-2">
            <button onClick={confirmPending} disabled={executing} className="flex-1 rounded-full bg-emerald-700 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50 active:scale-[0.98] transition">
              {executing ? "Ejecutando…" : "Confirmar operación"}
            </button>
            <button onClick={cancelPending} disabled={executing} className="rounded-full border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 active:scale-[0.98] transition">
              Cancelar
            </button>
          </div>
        </div>
      )}
      {pending?.status === "collecting" && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 px-4 py-2">
          <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-2">
            <span className="truncate text-xs text-slate-500">Completando el {KIND_LABEL[pending.kind] || "registro"}… podés cancelar cuando quieras.</span>
            <button onClick={cancelPending} disabled={executing} className="shrink-0 text-xs font-semibold text-red-600 underline underline-offset-4 disabled:opacity-50">Cancelar operación</button>
          </div>
        </div>
      )}

      <div className="shrink-0 px-4 pb-4 pt-1">
        {textMode && (
          <form onSubmit={(e) => { e.preventDefault(); if (!recording) void send(); }} className="mx-auto mb-3 flex w-full max-w-xl items-center gap-2">
            <input
              autoFocus
              className="min-w-0 flex-1 rounded-full border border-slate-300 px-4 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-emerald-600 sm:text-sm"
              placeholder="Escribí tu mensaje…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={recording}
            />
            <button type="submit" disabled={busy || recording || !input.trim()} className="shrink-0 rounded-full bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50 active:scale-[0.98] transition">Enviar</button>
          </form>
        )}

        <div className="mx-auto flex w-full max-w-md items-end justify-between px-1">
          <button type="button" onClick={openHistory} className={sideBtn} aria-label="Ver historial de las últimas 24 horas">
            <span className={sideCircle}>
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3.5 12a8.5 8.5 0 1 1 2.5 5.8" /><path d="M3.5 12H8" /><path d="M3.5 12l2-2.5" /><path d="M12 8v4.5l3 1.8" />
              </svg>
            </span>
            <span className="text-[11px] font-medium">Historial</span>
          </button>

          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={toggleRecording}
              disabled={transcribing || loading || executing}
              aria-label={recording ? "Detener grabación y enviar" : "Hablar con el asistente"}
              className={`flex h-[72px] w-[72px] items-center justify-center rounded-full text-white shadow-xl transition active:scale-95 disabled:opacity-60 ${recording ? "animate-pulse bg-red-500" : "bg-gradient-to-br from-teal-400 to-emerald-600 hover:from-teal-500 hover:to-emerald-700"}`}
            >
              {recording ? (
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" />
                </svg>
              )}
            </button>
            <span className={`text-xs font-bold ${recording ? "text-red-500" : "text-slate-800"}`}>{recording ? `Grabando 0:${String(seconds).padStart(2, "0")}` : "Hablar"}</span>
          </div>

          <button type="button" onClick={() => setTextMode((v) => !v)} className={`${sideBtn} ${textMode ? "text-emerald-700" : ""}`} aria-label={textMode ? "Ocultar teclado" : "Chatear por texto"} aria-pressed={textMode}>
            <span className={`${sideCircle} ${textMode ? "border-emerald-300 bg-emerald-50" : ""}`}>
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                <rect x="3" y="6" width="18" height="12" rx="2" />
                <path d="M6.5 9.5h.01M10 9.5h.01M13.5 9.5h.01M17 9.5h.01M6.5 12.5h.01M17 12.5h.01M9 15h6" strokeWidth="2.4" />
              </svg>
            </span>
            <span className="text-[11px] font-medium">Chatear</span>
          </button>
        </div>
      </div>

      {historyOpen && (
        <div className="absolute inset-0 z-20 flex flex-col bg-white">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <p className="font-bold text-slate-900">Historial</p>
              <p className="text-xs text-slate-400">Solo se conserva las últimas 24 horas.</p>
            </div>
            <button onClick={() => setHistoryOpen(false)} aria-label="Cerrar historial" className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-lg leading-none text-slate-600 hover:bg-slate-200">×</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            <div className="mx-auto w-full max-w-xl space-y-3">
              {records.length === 0 && <p className="py-8 text-center text-sm text-slate-400">No hay historial de las últimas 24 horas.</p>}
              {records.map((r, i) => (
                <div key={i} className={`flex ${r.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] rounded-3xl px-4 py-2.5 ${r.role === "user" ? "rounded-br-md bg-emerald-700 text-white" : "rounded-bl-md bg-slate-100 text-slate-800"}`}>
                    <p className="whitespace-pre-line text-sm leading-relaxed">{r.text}</p>
                    <p className={`mt-1 text-[10px] ${r.role === "user" ? "text-emerald-100" : "text-slate-400"}`}>
                      {new Date(r.ts).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })} · {new Date(r.ts).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="shrink-0 border-t border-slate-100 px-4 py-3">
            <button onClick={clearHistory} disabled={records.length === 0} className="w-full rounded-full border border-red-200 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
              Borrar historial
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
