import AssistantChat from "../components/AssistantChat";
import { cardCls } from "../components/AdminLayout";

export default function AsistentePage() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-4 hidden shrink-0 md:block">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Asistente de Katana</h1>
        <p className="mt-1 text-sm text-slate-500">Pedí lo que necesitás con tus palabras — por texto o por voz. Antes de guardar cualquier registro, te pido confirmación.</p>
      </header>
      <div className={`${cardCls} flex min-h-0 flex-1 flex-col overflow-hidden p-0`}>
        <AssistantChat />
      </div>
    </div>
  );
}
