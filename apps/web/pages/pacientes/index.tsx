import { useEffect, useState } from "react";
import Link from "next/link";
import { cardCls, inputCls, labelCls, primaryBtn } from "../../components/AdminLayout";
import Modal from "../../components/Modal";
import RowMenu from "../../components/RowMenu";
import { api, shortDate } from "../../src/lib/api";

interface Patient { _id: string; name: string; registrationDate: string; }

export default function PacientesPage() {
  const [items, setItems] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [bajaFor, setBajaFor] = useState<Patient | null>(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");

  const load = async () => { try { setItems(await api.get<Patient[]>("/api/patients")); } catch (e: any) { setError(e.message); } };
  useEffect(() => { load(); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError(null);
    try {
      await api.post("/api/patients", { name });
      setName(""); setOpen(false); await load();
    } catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };

  const confirmRemove = async () => {
    if (!bajaFor) return;
    setSaving(true); setError(null);
    try {
      await api.del(`/api/patients/${bajaFor._id}`);
      setBajaFor(null);
      await load();
    } catch (e: any) { setError(e.message); setBajaFor(null); } finally { setSaving(false); }
  };

  const filtered = items.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-4 flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Pacientes</h1>
          <p className="mt-1 text-sm text-slate-500">{items.length} pacientes activos.</p>
        </div>
        <button className={`${primaryBtn} w-full sm:w-auto`} onClick={() => { setError(null); setOpen(true); }}>+ Nuevo paciente</button>
      </header>
      {error && <div className="mb-3 shrink-0 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{error}</div>}

      <input className="mb-3 w-full shrink-0 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 sm:max-w-sm" placeholder="Buscar paciente…" value={search} onChange={(e) => setSearch(e.target.value)} />

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {filtered.map((p) => (
          <Link key={p._id} href={`/pacientes/${p._id}`} className={`${cardCls} flex items-center justify-between gap-3 active:bg-slate-50 transition`}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{p.name}</p>
              <p className="text-xs text-slate-400">Ingresó el {shortDate(p.registrationDate)}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <span className="hidden rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white sm:inline-flex">Ver movimientos</span>
              <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
                <RowMenu label={`Acciones de ${p.name}`} actions={[{ label: "Dar de baja", danger: true, onClick: () => { setError(null); setBajaFor(p); } }]} />
              </span>
            </div>
          </Link>
        ))}
        {filtered.length === 0 && <div className={`${cardCls} py-10 text-center text-sm text-slate-400`}>No hay pacientes. Tocá “+ Nuevo paciente” para crear el primero.</div>}
      </div>

      <Modal open={!!bajaFor} onClose={() => setBajaFor(null)} title="Dar de baja paciente">
        <div className="space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="8" r="3.5" /><path d="M4.5 20c.8-3.6 3.9-5.5 7.5-5.5s6.7 1.9 7.5 5.5" /><path d="M6 6l12 12" />
            </svg>
          </div>
          <div className="text-center">
            <p className="font-semibold text-slate-900">¿Seguro que querés dar de baja a “{bajaFor?.name}”?</p>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              El paciente deja de aparecer en la lista de activos{bajaFor ? <> (ingresó el <b>{shortDate(bajaFor.registrationDate)}</b>)</> : null}.
              Su historial de compras se conserva en Movimientos.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button type="button" onClick={() => setBajaFor(null)} className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 active:scale-[0.98] transition">Cancelar</button>
            <button type="button" onClick={confirmRemove} disabled={saving} className="rounded-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-50 active:scale-[0.98] transition">{saving ? "Dando de baja…" : "Sí, dar de baja"}</button>
          </div>
        </div>
      </Modal>

      <Modal open={open} onClose={() => setOpen(false)} title="Nuevo paciente">
        <form onSubmit={submit} className="space-y-4">
          <div><label className={labelCls}>Nombre *</label><input required autoFocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: María González" /></div>
          <p className="text-xs text-slate-400">La fecha de ingreso se guarda automáticamente al crear el paciente.</p>
          <button disabled={saving} className={`${primaryBtn} w-full`}>{saving ? "Guardando…" : "Crear paciente"}</button>
        </form>
      </Modal>
    </div>
  );
}
