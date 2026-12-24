import { useEffect, useState } from "react";
import Link from "next/link";
import { cardCls, dangerBtn, inputCls, labelCls, primaryBtn } from "../../components/AdminLayout";
import Modal from "../../components/Modal";
import { api, shortDate } from "../../src/lib/api";

interface Patient { _id: string; name: string; registrationDate: string; }

export default function PacientesPage() {
  const [items, setItems] = useState<Patient[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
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

  const remove = async (p: Patient) => {
    if (!window.confirm(`¿Dar de baja a "${p.name}"?`)) return;
    try { await api.del(`/api/patients/${p._id}`); await load(); } catch (e: any) { setError(e.message); }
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
          <div key={p._id} className={`${cardCls} flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold">{p.name}</p>
              <p className="text-xs text-slate-400">Ingresó el {shortDate(p.registrationDate)}</p>
            </div>
            <div className="flex gap-2">
              <Link href={`/pacientes/${p._id}`} className="rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white active:scale-[0.98] transition">Ver movimientos</Link>
              <button className={dangerBtn} onClick={() => remove(p)}>Baja</button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && <div className={`${cardCls} py-10 text-center text-sm text-slate-400`}>No hay pacientes. Tocá “+ Nuevo paciente” para crear el primero.</div>}
      </div>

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
