import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { cardCls, labelCls, inputCls, primaryBtn, ghostBtn } from "../components/AdminLayout";
import Modal from "../components/Modal";
import { api, money, shortDate } from "../src/lib/api";

interface Txn { _id: string; type: "income" | "expense"; description: string; amount: number; date: string; paymentMethod?: string; patientName?: string; supplierName?: string; }
interface DebtPayment { amount: number; paymentMethod?: string; date: string; }
interface Debt { _id: string; supplierId: string; supplierName: string; description: string; amount: number; paidAmount: number; date: string; payments?: DebtPayment[]; }
interface Product { _id: string; name: string; stock: number; pricePerGram: number; }

type Method = "cash" | "transfer";
const METHODS: { id: Method; label: string }[] = [
  { id: "cash", label: "Efectivo" },
  { id: "transfer", label: "Transferencia" },
];
const methodOf = (t: Txn): Method => (t.paymentMethod === "transfer" ? "transfer" : "cash");

type Preset = "hoy" | "7d" | "30d" | "mes" | "anio" | "todo" | "custom";
const PRESETS: { id: Preset; label: string }[] = [
  { id: "hoy", label: "Hoy" },
  { id: "7d", label: "Últimos 7 días" },
  { id: "30d", label: "Últimos 30 días" },
  { id: "mes", label: "Este mes" },
  { id: "anio", label: "Este año" },
  { id: "todo", label: "Histórico completo" },
];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const inRange = (value: string | Date, start: Date | null, endExclusive: Date | null) => {
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return false;
  if (start && t < start.getTime()) return false;
  if (endExclusive && t >= endExclusive.getTime()) return false;
  return true;
};
const signed = (n: number) => (n > 0 ? `+${money(n)}` : money(n));
const balanceClass = (n: number) => (n > 0 ? "text-emerald-700" : n < 0 ? "text-red-600" : "text-slate-800");

export default function FinanzasPage() {
  const [txns, setTxns] = useState<Txn[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [preset, setPreset] = useState<Preset>("30d");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [rangeOpen, setRangeOpen] = useState(false);
  const [draftDesde, setDraftDesde] = useState("");
  const [draftHasta, setDraftHasta] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [t, d, p] = await Promise.all([api.get<Txn[]>("/api/finance"), api.get<Debt[]>("/api/debts"), api.get<Product[]>("/api/products")]);
        setTxns(t); setDebts(d); setProducts(p);
      } catch (e: any) { setError(e.message || "Error al cargar finanzas"); }
      finally { setLoading(false); }
    })();
  }, []);

  const range = useMemo((): { start: Date | null; endExclusive: Date | null } => {
    const today = startOfDay(new Date());
    const tomorrow = addDays(today, 1);
    switch (preset) {
      case "hoy": return { start: today, endExclusive: tomorrow };
      case "7d": return { start: addDays(today, -6), endExclusive: tomorrow };
      case "30d": return { start: addDays(today, -29), endExclusive: tomorrow };
      case "mes": return { start: new Date(today.getFullYear(), today.getMonth(), 1), endExclusive: tomorrow };
      case "anio": return { start: new Date(today.getFullYear(), 0, 1), endExclusive: tomorrow };
      case "custom": return {
        start: desde ? startOfDay(new Date(`${desde}T00:00:00`)) : null,
        endExclusive: hasta ? addDays(startOfDay(new Date(`${hasta}T00:00:00`)), 1) : null,
      };
      default: return { start: null, endExclusive: null };
    }
  }, [preset, desde, hasta]);

  const period = useMemo(() => txns.filter((t) => inRange(t.date, range.start, range.endExclusive)), [txns, range]);
  const periodIncome = period.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
  const periodExpense = period.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
  const periodBalance = periodIncome - periodExpense;

  const totalsByMethod = (list: Txn[]) =>
    METHODS.map((m) => {
      const income = list.filter((t) => t.type === "income" && methodOf(t) === m.id).reduce((s, t) => s + Number(t.amount), 0);
      const expense = list.filter((t) => t.type === "expense" && methodOf(t) === m.id).reduce((s, t) => s + Number(t.amount), 0);
      return { ...m, income, expense, balance: income - expense };
    });
  const allTimeByMethod = useMemo(() => totalsByMethod(txns), [txns]);
  const periodByMethod = useMemo(() => totalsByMethod(period), [period]);
  const allTimeBalance = allTimeByMethod.reduce((s, m) => s + m.balance, 0);

  const pendingBySupplier = useMemo(() => {
    const map = new Map<string, { name: string; pending: number }>();
    for (const d of debts) {
      const pending = Math.max(0, Number(d.amount) - Number(d.paidAmount || 0));
      if (pending <= 0) continue;
      const row = map.get(d.supplierId) || { name: d.supplierName, pending: 0 };
      row.pending += pending;
      map.set(d.supplierId, row);
    }
    return [...map.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.pending - a.pending);
  }, [debts]);
  const pendingDebtTotal = pendingBySupplier.reduce((s, x) => s + x.pending, 0);
  const newDebtsInPeriod = debts.filter((d) => inRange(d.date, range.start, range.endExclusive)).reduce((s, d) => s + Number(d.amount), 0);
  const paymentsInPeriod = debts.reduce((s, d) => s + (d.payments || []).filter((p) => inRange(p.date, range.start, range.endExclusive)).reduce((a, p) => a + Number(p.amount), 0), 0);

  const stockValue = products.reduce((s, p) => s + Number(p.stock) * Number(p.pricePerGram), 0);
  const stockGrams = products.reduce((s, p) => s + Number(p.stock), 0);
  const projectedNet = stockValue - pendingDebtTotal;

  const buckets = useMemo(() => {
    type Row = { key: string; label: string; income: number; expense: number };
    const map = new Map<string, Row>();
    const ensure = (key: string, label: string) => {
      if (!map.has(key)) map.set(key, { key, label, income: 0, expense: 0 });
      return map.get(key)!;
    };
    const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const monthLabel = (d: Date) => d.toLocaleDateString("es-AR", { month: "short", year: "2-digit" });
    const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const dayLabel = (d: Date) => d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" });
    const byDay = !!(range.start && range.endExclusive && range.endExclusive.getTime() - range.start.getTime() <= 31 * 86400000);
    for (const t of period) {
      const d = new Date(t.date);
      const row = ensure(byDay ? dayKey(d) : monthKey(d), byDay ? dayLabel(d) : monthLabel(d));
      if (t.type === "income") row.income += Number(t.amount); else row.expense += Number(t.amount);
    }
    // Solo buckets con datos, más los huecos que quedan entre el primero y el ultimo con movimientos.
    if (period.length > 0) {
      const dates = period.map((t) => new Date(t.date)).sort((a, b) => a.getTime() - b.getTime());
      let cursor = byDay ? startOfDay(dates[0]) : new Date(dates[0].getFullYear(), dates[0].getMonth(), 1);
      const last = dates[dates.length - 1];
      while (cursor.getTime() <= last.getTime()) {
        ensure(byDay ? dayKey(cursor) : monthKey(cursor), byDay ? dayLabel(cursor) : monthLabel(cursor));
        cursor = byDay ? addDays(cursor, 1) : new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      }
    }
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
  }, [period, range]);
  const maxBucket = Math.max(1, ...buckets.map((b) => Math.max(b.income, b.expense)));

  const topBy = (list: Txn[], key: "patientName" | "supplierName") => {
    const map = new Map<string, number>();
    for (const t of list) {
      const name = (t[key] || "").trim();
      if (name) map.set(name, (map.get(name) || 0) + Number(t.amount));
    }
    return [...map.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount).slice(0, 5);
  };
  const topIncomePatients = topBy(period.filter((t) => t.type === "income"), "patientName");
  const topExpenseSuppliers = topBy(period.filter((t) => t.type === "expense"), "supplierName");

  const rangeLabel = !range.start && !range.endExclusive
    ? "Histórico completo"
    : `${range.start ? shortDate(range.start) : "…"} — ${range.endExclusive ? shortDate(addDays(range.endExclusive, -1)) : "hoy"}`;

  const handlePresetChange = (value: Preset) => {
    setPreset(value);
    if (value !== "custom") { setDesde(""); setHasta(""); }
  };

  const compactInput = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 sm:text-sm";
  const compactLabel = "mb-1 block text-[11px] font-medium text-slate-500";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-3 shrink-0 sm:mb-4">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Finanzas</h1>
        <p className="mt-0.5 text-xs text-slate-500 sm:mt-1 sm:text-sm">Tu posición actual e histórica · <span className="font-medium text-slate-700">{rangeLabel}</span></p>
      </header>

      <section className="mb-2.5 shrink-0 rounded-2xl border border-slate-200 bg-white/80 px-3 py-2.5">
        {/* Mobile: período + botón para fechas personalizadas */}
        <div className="flex items-end gap-2 sm:hidden">
          <div className="min-w-0 flex-1">
            <label className={compactLabel} htmlFor="fin-periodo-m">Período</label>
            <select
              id="fin-periodo-m"
              className={compactInput}
              value={preset}
              onChange={(e) => {
                const v = e.target.value as Preset;
                if (v === "custom") { setDraftDesde(desde); setDraftHasta(hasta); setRangeOpen(true); }
                else handlePresetChange(v);
              }}
              aria-label="Seleccionar período"
            >
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              <option value="custom">Personalizado…</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => { setDraftDesde(desde); setDraftHasta(hasta); setRangeOpen(true); }}
            className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            {preset === "custom" ? "Editar fechas" : "Fechas"}
          </button>
          {(preset !== "30d" || desde || hasta) && (
            <button onClick={() => { setPreset("30d"); setDesde(""); setHasta(""); }} className="shrink-0 pb-2 text-[11px] font-semibold text-emerald-700 underline underline-offset-4">Limpiar</button>
          )}
        </div>

        {/* Desktop: filtros en línea */}
        <div className="hidden sm:grid sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end sm:gap-2">
          <div>
            <label className={compactLabel} htmlFor="fin-periodo">Período</label>
            <select id="fin-periodo" className={compactInput} value={preset} onChange={(e) => handlePresetChange(e.target.value as Preset)} aria-label="Seleccionar período">
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              <option value="custom">Personalizado</option>
            </select>
          </div>
          <div className="min-w-0">
            <label className={compactLabel}>Desde</label>
            <input type="date" aria-label="Desde" className={compactInput} value={desde} onChange={(e) => { setDesde(e.target.value); setPreset("custom"); }} />
          </div>
          <div className="min-w-0">
            <label className={compactLabel}>Hasta</label>
            <input type="date" aria-label="Hasta" className={compactInput} value={hasta} onChange={(e) => { setHasta(e.target.value); setPreset("custom"); }} />
          </div>
          {(preset !== "30d" || desde || hasta) && (
            <div className="pb-1.5">
              <button onClick={() => { setPreset("30d"); setDesde(""); setHasta(""); }} className="text-[11px] font-semibold text-emerald-700 underline underline-offset-4">Restablecer</button>
            </div>
          )}
        </div>
      </section>

      <Modal open={rangeOpen} onClose={() => setRangeOpen(false)} title="Período personalizado">
        <div className="space-y-4">
          <div>
            <label className={labelCls}>Desde</label>
            <input type="date" className={inputCls} value={draftDesde} onChange={(e) => setDraftDesde(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Hasta</label>
            <input type="date" className={inputCls} value={draftHasta} onChange={(e) => setDraftHasta(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button type="button" onClick={() => { setDraftDesde(""); setDraftHasta(""); setDesde(""); setHasta(""); setPreset("30d"); setRangeOpen(false); }} className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50">Limpiar</button>
            <button type="button" onClick={() => { setDesde(draftDesde); setHasta(draftHasta); setPreset("custom"); setRangeOpen(false); }} className={`${primaryBtn} w-full`}>Aplicar</button>
          </div>
        </div>
      </Modal>

      {error && <div className="mb-3 shrink-0 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{error}</div>}
      {loading && <p className="shrink-0 text-sm text-slate-500">Cargando finanzas…</p>}

      {!loading && (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 pb-1">
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className={cardCls}><p className="text-xs font-medium text-slate-500 sm:text-sm">Ingresos del período</p><p className="mt-1 truncate text-xl font-bold text-emerald-700 sm:text-3xl">{money(periodIncome)}</p><p className="mt-0.5 text-[11px] text-slate-400 sm:text-xs">{period.filter((t) => t.type === "income").length} movimientos</p></div>
            <div className={cardCls}><p className="text-xs font-medium text-slate-500 sm:text-sm">Egresos del período</p><p className="mt-1 truncate text-xl font-bold text-red-600 sm:text-3xl">{money(periodExpense)}</p><p className="mt-0.5 text-[11px] text-slate-400 sm:text-xs">{period.filter((t) => t.type === "expense").length} movimientos</p></div>
            <div className={cardCls}><p className="text-xs font-medium text-slate-500 sm:text-sm">Balance del período</p><p className={`mt-1 truncate text-xl font-bold sm:text-3xl ${balanceClass(periodBalance)}`}>{signed(periodBalance)}</p><p className="mt-0.5 text-[11px] text-slate-400 sm:text-xs">{periodBalance > 0 ? "Positivo" : periodBalance < 0 ? "Negativo" : "Sin diferencia"}</p></div>
            <div className={cardCls}><p className="text-xs font-medium text-slate-500 sm:text-sm">Balance histórico total</p><p className={`mt-1 truncate text-xl font-bold sm:text-3xl ${balanceClass(allTimeBalance)}`}>{signed(allTimeBalance)}</p><p className="mt-0.5 text-[11px] text-slate-400 sm:text-xs">Desde el inicio · {txns.length} movimientos</p></div>
          </section>

          <section className={cardCls}>
            <h2 className="font-semibold">Posición por medio de pago</h2>
            <p className="mt-0.5 text-xs text-slate-400">Saldo acumulado histórico (lo que tenés en cada medio) y movimiento del período seleccionado.</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {METHODS.map((m) => {
                const all = allTimeByMethod.find((x) => x.id === m.id)!;
                const per = periodByMethod.find((x) => x.id === m.id)!;
                return (
                  <div key={m.id} className="rounded-2xl bg-slate-50 px-4 py-3">
                    <p className="text-sm font-semibold">{m.label}</p>
                    <p className={`mt-1 text-2xl font-bold ${balanceClass(all.balance)}`}>{signed(all.balance)}</p>
                    <p className="text-[11px] text-slate-400">saldo histórico</p>
                    <p className="mt-2 text-xs text-slate-500">Período: <span className="font-semibold text-emerald-700">+{money(per.income)}</span> · <span className="font-semibold text-red-600">−{money(per.expense)}</span> · <span className={`font-bold ${balanceClass(per.balance)}`}>{signed(per.balance)}</span></p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className={cardCls}>
              <h2 className="font-semibold">Deudas a proveedores</h2>
              <p className="mt-1 text-sm">Pendiente actual: <b className={pendingDebtTotal > 0 ? "text-red-600" : "text-emerald-700"}>{money(pendingDebtTotal)}</b> en {pendingBySupplier.length} proveedor{pendingBySupplier.length === 1 ? "" : "es"}</p>
              <div className="mt-3 space-y-1.5 text-sm">
                {pendingBySupplier.length === 0 && <p className="text-slate-400">Sin deuda pendiente.</p>}
                {pendingBySupplier.map((x) => (
                  <div key={x.id} className="flex items-center justify-between gap-2"><span className="truncate text-slate-600">{x.name}</span><b className="text-red-600">{money(x.pending)}</b></div>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-sm">
                <div><p className="text-xs text-slate-400">Deudas cargadas en el período</p><p className="font-bold">{money(newDebtsInPeriod)}</p></div>
                <div><p className="text-xs text-slate-400">Pagos a proveedores en el período</p><p className="font-bold">{money(paymentsInPeriod)}</p></div>
              </div>
              <Link href="/proveedores" className="mt-3 inline-block text-xs font-semibold text-emerald-700">Ver proveedores →</Link>
            </div>

            <div className={cardCls}>
              <h2 className="font-semibold">Proyección de stock</h2>
              <p className="mt-0.5 text-xs text-slate-400">Si vendieras todo el stock al precio actual (por gramo).</p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div><p className="text-[11px] text-slate-400">Stock total</p><p className="text-lg font-bold">{stockGrams} g</p></div>
                <div><p className="text-[11px] text-slate-400">Valor potencial</p><p className="truncate text-lg font-bold text-emerald-700">{money(stockValue)}</p></div>
                <div><p className="text-[11px] text-slate-400">Neto tras deuda</p><p className={`truncate text-lg font-bold ${balanceClass(projectedNet)}`}>{signed(projectedNet)}</p></div>
              </div>
              <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
                {products.length === 0 && <p className="text-slate-400">Sin productos en stock.</p>}
                {products.map((p) => (
                  <div key={p._id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-slate-600">{p.name} <span className="text-xs text-slate-400">· {p.stock} g × {money(p.pricePerGram)}</span></span>
                    <b>{money(Number(p.stock) * Number(p.pricePerGram))}</b>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="font-semibold">Ingresos vs egresos</h2>
            <p className="mt-0.5 text-xs text-slate-400">{buckets.length <= 31 && range.start ? "Por día en el período seleccionado." : "Por mes en el período seleccionado."} Verde: ingresos · Rojo: egresos</p>
            <div className="mt-3 space-y-2">
              {buckets.length === 0 && <p className="text-sm text-slate-400">Sin movimientos en este período.</p>}
              {buckets.map((b) => (
                <div key={b.key} className="grid grid-cols-[76px_1fr_auto] items-center gap-2 text-xs">
                  <span className="capitalize text-slate-500">{b.label}</span>
                  <span className="space-y-1">
                    <span className="block h-2 rounded-full bg-emerald-500" style={{ width: `${(b.income / maxBucket) * 100}%` }} />
                    <span className="block h-2 rounded-full bg-red-400" style={{ width: `${(b.expense / maxBucket) * 100}%` }} />
                  </span>
                  <span className="text-right text-emerald-700">+{money(b.income)}<span className="block text-red-500">−{money(b.expense)}</span></span>
                </div>
              ))}
            </div>
          </section>

          <section className="grid grid-cols-1 gap-3 pb-2 lg:grid-cols-2">
            <div className={cardCls}>
              <h2 className="font-semibold">Top ingresos por paciente</h2>
              <div className="mt-3 space-y-1.5 text-sm">
                {topIncomePatients.length === 0 && <p className="text-slate-400">Sin ingresos de pacientes en el período.</p>}
                {topIncomePatients.map((x) => (
                  <div key={x.name} className="flex items-center justify-between gap-2"><span className="truncate text-slate-600">{x.name}</span><b className="text-emerald-700">{money(x.amount)}</b></div>
                ))}
              </div>
            </div>
            <div className={cardCls}>
              <h2 className="font-semibold">Top egresos a proveedores</h2>
              <div className="mt-3 space-y-1.5 text-sm">
                {topExpenseSuppliers.length === 0 && <p className="text-slate-400">Sin pagos a proveedores en el período.</p>}
                {topExpenseSuppliers.map((x) => (
                  <div key={x.name} className="flex items-center justify-between gap-2"><span className="truncate text-slate-600">{x.name}</span><b className="text-red-600">{money(x.amount)}</b></div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
