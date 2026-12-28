import { useEffect, useState } from "react";
import Link from "next/link";
import { cardCls } from "../components/AdminLayout";
import { api, money, shortDate } from "../src/lib/api";

interface Kpis { totalProducts: number; totalPatients: number; totalTransactions: number; incomeAmount: number; expenseAmount: number; totalStockGrams?: number; pendingDebtAmount?: number; suppliersWithDebt?: number; debtsBySupplier?: { supplierId: string; supplierName: string; pendingAmount: number }[]; }
interface Chart { labels: string[]; data: number[]; }
interface FinanceChart { labels: string[]; income: number[]; expense: number[]; }
interface Txn { _id: string; type: "income" | "expense"; description: string; amount: number; date: string; paymentMethod?: string; productName?: string; grams?: number; patientName?: string; }

export default function HomePage() {
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [stockChart, setStockChart] = useState<Chart>({ labels: [], data: [] });
  const [financeChart, setFinanceChart] = useState<FinanceChart>({ labels: [], income: [], expense: [] });
  const [recent, setRecent] = useState<Txn[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [k, sc, fc, txns] = await Promise.all([
          api.get<Kpis>("/api/dashboard"),
          api.get<Chart>("/api/dashboard/products-chart"),
          api.get<FinanceChart>("/api/dashboard/finance-chart"),
          api.get<Txn[]>("/api/finance"),
        ]);
        // Solo los que entran en pantalla: el dashboard no scrollea.
        setKpis(k); setStockChart(sc); setFinanceChart(fc); setRecent(txns.slice(0, 3));
      } catch (e: any) { setError(e.message || "Error al cargar el dashboard"); }
    })();
  }, []);

  const balance = (kpis?.incomeAmount || 0) - (kpis?.expenseAmount || 0);
  const maxStock = Math.max(1, ...stockChart.data);
  const maxFinance = Math.max(1, ...financeChart.income, ...financeChart.expense);

  const pendingDebt = kpis?.pendingDebtAmount ?? 0;
  const debtSuppliers = kpis?.suppliersWithDebt ?? 0;
  const cards = [
    { label: "Productos", value: kpis ? String(kpis.totalProducts) : "—", hint: `${kpis?.totalStockGrams ?? 0} g en stock`, desktopOnly: true },
    { label: "Pacientes", value: kpis ? String(kpis.totalPatients) : "—", hint: "Activos", desktopOnly: true },
    { label: "Ingresos", value: kpis ? money(kpis.incomeAmount) : "—", hint: `${kpis?.totalTransactions ?? 0} movimientos`, green: true },
    { label: "Egresos", value: kpis ? money(kpis.expenseAmount) : "—", hint: `Balance ${money(balance)}` },
    {
      label: "Deuda a proveedores", value: kpis ? money(pendingDebt) : "—",
      hint: pendingDebt > 0
        ? (kpis?.debtsBySupplier?.map((d) => `${d.supplierName} ${money(d.pendingAmount)}`).join(" · ") || `En ${debtSuppliers} proveedor${debtSuppliers === 1 ? "" : "es"}`)
        : "Sin deuda pendiente",
      red: pendingDebt > 0, span: "col-span-2 lg:col-span-1",
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="mb-4 shrink-0">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">Resumen en vivo de stock, pacientes y movimientos.</p>
      </header>
      {error && <div className="mb-3 shrink-0 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{error}</div>}

      <section className="grid shrink-0 grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5 lg:gap-4">
        {cards.map((c: any) => (
          <div key={c.label} className={`${cardCls} ${c.desktopOnly ? "hidden lg:block" : ""} p-2.5 sm:p-5 ${c.span || ""}`}>
            <p className="text-[11px] font-medium text-slate-500 sm:text-sm">{c.label}</p>
            <p className={`mt-0.5 truncate text-base font-bold sm:mt-1 sm:text-2xl lg:text-[1.65rem] ${c.green ? "text-emerald-700" : ""} ${c.red ? "text-red-600" : ""}`}>{c.value}</p>
            <p title={c.hint} className="mt-0.5 truncate text-[10px] text-slate-400 sm:text-xs">{c.hint}</p>
          </div>
        ))}
      </section>

      <section className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-hidden lg:grid lg:grid-cols-2 lg:gap-4">
        <div className={`${cardCls} min-h-0 flex-[1.6] overflow-y-auto p-3 sm:p-5 lg:flex-none lg:overflow-hidden`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold sm:text-base">Stock por producto</h2>
            <Link href="/productos" className="text-xs font-semibold text-emerald-700">Ver productos →</Link>
          </div>
          <div className="mt-2 space-y-1.5 sm:mt-3 sm:space-y-2.5 lg:space-y-1.5">
            {stockChart.labels.length === 0 && <p className="text-sm text-slate-400">Todavía no hay productos cargados.</p>}
            {stockChart.labels.map((label, i) => (
              <div key={label + i}>
                <div className="mb-0.5 flex justify-between text-[11px] sm:text-xs lg:mb-0.5"><span className="truncate font-medium text-slate-600">{label}</span><span className="ml-2 shrink-0 font-semibold">{stockChart.data[i]} g</span></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 sm:h-3.5 lg:h-2"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${(stockChart.data[i] / maxStock) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>

        <div className={`${cardCls} hidden min-h-0 flex-1 overflow-hidden lg:block lg:flex-none`}>
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Movimientos · 6 meses</h2>
            <Link href="/movimientos" className="text-xs font-semibold text-emerald-700">Ver todos →</Link>
          </div>
          <div className="mt-3 space-y-2 lg:space-y-1.5">
            {financeChart.labels.map((label, i) => (
              <div key={label} className="grid grid-cols-[72px_1fr_auto] items-center gap-2 text-xs">
                <span className="capitalize text-slate-500">{label}</span>
                <span className="space-y-1">
                  <span className="block h-2 rounded-full bg-emerald-500 lg:h-1.5" style={{ width: `${(financeChart.income[i] / maxFinance) * 100}%` }} />
                  <span className="block h-2 rounded-full bg-red-400 lg:h-1.5" style={{ width: `${(financeChart.expense[i] / maxFinance) * 100}%` }} />
                </span>
                <span className="text-right text-emerald-700">{money(financeChart.income[i])}<span className="block text-red-500">{money(financeChart.expense[i])}</span></span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">Verde: ingresos · Rojo: egresos</p>
        </div>
      </section>

      <section className={`${cardCls} mt-3 hidden shrink-0 p-4 sm:p-5 lg:block`}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Últimos movimientos</h2>
          <Link href="/movimientos" className="text-xs font-semibold text-emerald-700">Ver todos →</Link>
        </div>
        <div className="divide-y divide-slate-100">
          {recent.length === 0 && <p className="py-2 text-sm text-slate-400">Sin movimientos todavía. Cargá el primero desde Movimientos.</p>}
          {recent.map((t) => (
            <div key={t._id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{t.description}</p>
                <p className="truncate text-xs text-slate-400">{[shortDate(t.date), t.paymentMethod === "transfer" ? "Transferencia" : t.paymentMethod === "cash" ? "Efectivo" : "", t.productName, t.grams ? `${t.grams} g` : "", t.patientName].filter(Boolean).join(" · ")}</p>
              </div>
              <p className={`shrink-0 font-bold ${t.type === "income" ? "text-emerald-700" : "text-red-600"}`}>{t.type === "income" ? "+" : "−"}{money(t.amount)}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
