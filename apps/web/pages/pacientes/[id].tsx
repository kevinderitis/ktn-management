import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { cardCls } from "../../components/AdminLayout";
import { api, money, shortDate } from "../../src/lib/api";

interface Patient { _id: string; name: string; registrationDate: string; }
interface Txn { _id: string; type: string; description: string; amount: number; date: string; productName?: string; grams?: number; }

export default function PacienteDetailPage() {
  const router = useRouter();
  const { id } = router.query;
  const [patient, setPatient] = useState<Patient | null>(null);
  const [movements, setMovements] = useState<Txn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id || typeof id !== "string") return;
    (async () => {
      try {
        const [p, txns] = await Promise.all([
          api.get<Patient>(`/api/patients/${id}`),
          api.get<Txn[]>(`/api/finance?patientId=${encodeURIComponent(id)}`),
        ]);
        setPatient(p);
        setMovements(txns.filter((t) => t.type === "income"));
      } catch (e: any) { setError(e.message || "Error al cargar el paciente"); }
      finally { setLoading(false); }
    })();
  }, [id]);

  const total = movements.reduce((s, t) => s + Number(t.amount), 0);
  const grams = movements.reduce((s, t) => s + Number(t.grams || 0), 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Link href="/pacientes" className="shrink-0 text-sm font-semibold text-emerald-700">← Volver a pacientes</Link>
      {error && <div className="mt-4 shrink-0 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{error}</div>}
      {loading && <p className="mt-6 shrink-0 text-sm text-slate-500">Cargando…</p>}

      {!loading && patient && (
        <>
          <header className="mb-4 mt-3 shrink-0">
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{patient.name}</h1>
            <p className="mt-1 text-sm text-slate-500">Paciente desde el {shortDate(patient.registrationDate)}</p>
          </header>

          <section className="mb-3 grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-3">
            <div className={cardCls}><p className="text-xs font-medium text-slate-500 sm:text-sm">Compras</p><p className="mt-1 text-xl font-bold sm:text-3xl">{movements.length}</p></div>
            <div className={cardCls}><p className="text-xs font-medium text-slate-500 sm:text-sm">Total comprado</p><p className="mt-1 text-xl font-bold text-emerald-700 sm:text-3xl">{money(total)}</p></div>
            <div className={`${cardCls} col-span-2 lg:col-span-1`}><p className="text-xs font-medium text-slate-500 sm:text-sm">Gramos adquiridos</p><p className="mt-1 text-xl font-bold sm:text-3xl">{grams} g</p></div>
          </section>

          <section className={`${cardCls} min-h-0 flex-1 overflow-y-auto`}>
            <h2 className="font-semibold">Movimientos de compra (histórico)</h2>
            <div className="mt-2 divide-y divide-slate-100">
              {movements.length === 0 && <p className="py-4 text-sm text-slate-400">Este paciente todavía no tiene compras registradas. Se cargan desde Movimientos → Nuevo movimiento, tipo Ingreso.</p>}
              {movements.map((t) => (
                <div key={t._id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.description}</p>
                    <p className="truncate text-xs text-slate-400">{[t.productName, t.grams ? `${t.grams} g` : "", shortDate(t.date)].filter(Boolean).join(" · ")}</p>
                  </div>
                  <p className="shrink-0 font-bold text-emerald-700">+{money(t.amount)}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
