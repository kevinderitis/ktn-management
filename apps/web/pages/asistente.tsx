import { useEffect, useRef, useState } from "react";
import { cardCls, primaryBtn } from "../components/AdminLayout";
import { api } from "../src/lib/api";

interface Msg { role: "user" | "assistant"; text: string; }

const SUGGESTIONS = ["¿Cuánto stock hay?", "Resumen de finanzas", "¿Cuántos pacientes tengo?", "Últimos movimientos"];

export default function AsistentePage() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading]);
  useEffect(() => () => { try { recognitionRef.current?.stop(); } catch { /* noop */ } }, []);

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || loading) return;
    setMessages((m) => [...m, { role: "user", text }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api.post<{ reply: string }>("/api/assistant/chat", { message: text });
      setMessages((m) => [...m, { role: "assistant", text: res.reply }]);
    } catch (e: any) {
      setMessages((m) => [...m, { role: "assistant", text: e.message || "No pude responder. Probá de nuevo." }]);
    } finally { setLoading(false); }
  };

  const toggleVoice = () => {
    const Win: any = window as any;
    const SR = Win.SpeechRecognition || Win.webkitSpeechRecognition;
    if (!SR) {
      setVoiceError("Este navegador no soporta comandos de voz (probá Chrome). Podés escribir tu consulta igual.");
      return;
    }
    if (listening) { recognitionRef.current?.stop(); return; }
    setVoiceError(null);
    const rec = new SR();
    rec.lang = "es-AR";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event: any) => {
      const transcript = Array.from(event.results).map((r: any) => r[0].transcript).join(" ");
      if (transcript.trim()) send(transcript);
    };
    rec.onerror = () => setVoiceError("No se pudo escuchar. Revisá el micrófono y volvé a intentar.");
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try { rec.start(); } catch { setListening(false); }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-4 shrink-0">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Asistente</h1>
        <p className="mt-1 text-sm text-slate-500">Consultá por stock, finanzas y pacientes — por texto o por voz.</p>
      </header>

      <div className={`${cardCls} flex min-h-0 flex-1 flex-col overflow-hidden p-0`}>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
          {messages.length === 0 && (
            <div className="py-6 text-center">
              <p className="font-medium text-slate-700">Hola, soy el asistente de KTN</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-full border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm active:scale-95 transition">{s}</button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] whitespace-pre-line rounded-3xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "rounded-br-md bg-emerald-700 text-white" : "rounded-bl-md bg-slate-100 text-slate-800"}`}>{m.text}</div>
            </div>
          ))}
          {loading && <div className="flex justify-start"><div className="rounded-3xl rounded-bl-md bg-slate-100 px-4 py-3 text-sm text-slate-500">Escribiendo…</div></div>}
          <div ref={bottomRef} />
        </div>

        {voiceError && <p className="border-t border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-800">{voiceError}</p>}
        {listening && <p className="border-t border-red-100 bg-red-50 px-4 py-2 text-xs font-semibold text-red-600">Escuchando… hablá ahora</p>}

        <form
          onSubmit={(e) => { e.preventDefault(); send(); }}
          className="flex items-center gap-2 border-t border-slate-100 px-3 py-3 sm:px-4"
        >
          <button
            type="button"
            onClick={toggleVoice}
            aria-label={listening ? "Detener voz" : "Hablar"}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm transition active:scale-95 ${listening ? "animate-pulse bg-red-500 text-white" : "bg-slate-900 text-white hover:bg-slate-700"}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" />
            </svg>
          </button>
          <input
            className="min-w-0 flex-1 rounded-full border border-slate-300 px-4 py-2.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-emerald-600 sm:text-sm"
            placeholder={listening ? "Escuchando…" : "Escribí o dictá tu consulta…"}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit" disabled={loading || !input.trim()} className={`${primaryBtn} shrink-0 px-4`}>Enviar</button>
        </form>
      </div>
    </div>
  );
}
