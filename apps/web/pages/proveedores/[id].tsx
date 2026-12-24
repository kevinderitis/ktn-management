import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { cardCls, ghostBtn, inputCls, labelCls, primaryBtn } from "../../components/AdminLayout";
import Modal from "../../components/Modal";
import { api, money, shortDate } from "../../src/lib/api";

interface Supplier { _id: string; name: string; contact?: string; notes?: string; }
interface DebtPayment { amount: number; paymentMethod?: string; date: string; }
interface Debt { _id: string; supplierId: string; supplierName: string; description: string; amount: number; paidAmount: number; status: string; date: string; payments?: DebtPayment[]; }

const balanceOf = (d: Debt) => Math.max(0, Number(d.amount) - Number(d.paidAmount || 0));
const statusLabel = (d: Debt) => (balanceOf(d) <= 0 ? "Saldada" : Number(d.paidAmount) > 0 ? "Parcial" : "Pendiente");

export default function ProveedorDetailPage() {
  const router = useRouter();
  const { id } = router.query;
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [debtOpen, setDebtOpen] = useState(false);
  const [debtForm, setDebtForm] = useState({ description: "", amount: "", date: "" });
  const [payOpen, setPayOpen] = useState(false);
  const [payFor, setPayFor] = useState<Debt | null>(null);
  const [payForm, setPayForm] = useState({ amount: "", paymentMethod: "cash" as "cash" | "transfer", date: "" });

  const load = async () => {
    if (!id || typeof id !== "string") return;
    try {
      const [s, ds] = await Promise.all([
        api.get<Supplier>(`/api/suppliers/${id}`),
        api.get<Debt[]>(`/api/debts?supplierId=${encodeURIComponent(id)}`),
      ]);
      setSupplier(s); setDebts(ds);
    } catch (e: any) { setError(e.message || "Error al cargar el proveedor"); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (id) load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = debts.reduce((s, d) => s + Number(d.amount), 0);
  const paid = debts.reduce((s, d) => s + Number(d.paidAmount || 0), 0);
  const pending = total - paid;

  const openDebt = () => { setError(null); setDebtForm({ description: "", amount: "", date: new Date().toISOString().slice(0, 10) }); setDebtOpen(true); };
  const openPay = (d: Debt) => { setError(null); setPayFor(d); setPayForm({ amount: "", paymentMethod: "cash", date: new Date().toISOString().slice(0, 10) }); setPayOpen(true); };

  const submitDebt = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError(null);
    try { await api.post("/api/debts", { supplierId: id, ...debtForm, amount: Number(debtForm.amount) }); setDebtOpen(false); await load(); }
    catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault(); if (!payFor) return; setSaving(true); setError(null);
    try { await api.post(`/api/debts/${payFor._id}/payments`, { ...payForm, amount: Number(payForm.amount) }); setPayOpen(false); await load(); }
    catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Link href="/proveedores" className="shrink-0 text-sm font-semibold text-emerald-700">← Volver a proveedores</Link>
      {error && <div className="mt-3 shrink-0 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{error}</div>}
      {loading && <p className="mt-6 text-sm text-slate-500">Cargando…</p>}

      {!loading && supplier && (
        <>
          <header className="mb-4 mt-3 flex shrink-0 flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-bold tracking-tight md:text-3xl">{supplier.name}</h1>
              <p className="mt-1 truncate text-sm text-slate-500">{[supplier.contact, supplier.notes].filter(Boolean).join(" · ") || "Sin contacto cargado"}</p>
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
              <button className={`${ghostBtn} flex-1 sm:flex-none`} onClick={openDebt}>+ Nueva deuda</button>
              <button className={`${primaryBtn} flex-1 sm:flex-none`} disabled={pending <= 0} onClick={() => { const d = debts.find((x) => balanceOf(x) > 0); if (d) openPay(d); }}>Registrar pago</button>
            </div>
          </header>

          <section className="mb-3 grid shrink-0 grid-cols-3 gap-3">
            <div className={cardCls}><p className="text-xs text-slate-500 sm:text-sm">Deuda total</p><p className="mt-1 text-base font-bold sm:text-2xl">{money(total)}</p></div>
            <div className={cardCls}><p className="text-xs text-slate-500 sm:text-sm">Pagado</p><p className="mt-1 text-base font-bold text-emerald-700 sm:text-2xl">{money(paid)}</p></div>
            <div className={cardCls}><p className="text-xs text-slate-500 sm:text-sm">Pendiente</p><p className={`mt-1 text-base font-bold sm:text-2xl ${pending > 0 ? "text-red-600" : "text-emerald-700"}`}>{money(pending)}</p></div>
          </section>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            <h2 className="shrink-0 font-semibold">Deudas</h2>
            {debts.map((d) => {
              const balance = balanceOf(d);
              const pct = Number(d.amount) > 0 ? Math.min(100, (Number(d.paidAmount || 0) / Number(d.amount)) * 100) : 0;
              return (
                <div key={d._id} className={cardCls}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{d.description}</p>
                      <p className="text-xs text-slate-400">Cargada el {shortDate(d.date)}</p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${balance <= 0 ? "bg-emerald-100 text-emerald-800" : Number(d.paidAmount) > 0 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700"}`}>{statusLabel(d)}</span>
                  </div>
                  <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${balance <= 0 ? "bg-emerald-600" : "bg-red-400"}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <p className="text-slate-500">Pagado <b className="text-slate-800">{money(d.paidAmount || 0)}</b> de <b className="text-slate-800">{money(d.amount)}</b>{balance > 0 && <> · quedan <b className="text-red-600">{money(balance)}</b></>}</p>
                    {balance > 0 && <button className={primaryBtn} onClick={() => openPay(d)}>Registrar pago</button>}
                  </div>
                  {(d.payments || []).length > 0 && (
                    <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
                      {(d.payments || []).map((pay, i) => (
                        <li key={i} className="flex justify-between gap-2">
                          <span>{shortDate(pay.date)} · {pay.paymentMethod === "transfer" ? "Transferencia" : "Efectivo"}</span>
                          <b className="text-slate-700">−{money(pay.amount)}</b>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
            {debts.length === 0 && <div className={`${cardCls} py-10 text-center text-sm text-slate-400`}>Este proveedor no tiene deudas cargadas. Si ingresa stock a crédito, cargalo con “+ Nueva deuda”.</div>}
          </div>

          <Modal open={debtOpen} onClose={() => setDebtOpen(false)} title={`Nueva deuda · ${supplier.name}`}>
            <form onSubmit={submitDebt} className="space-y-4">
              <div><label className={labelCls}>Concepto</label><input className={inputCls} value={debtForm.description} onChange={(e) => setDebtForm({ ...debtForm, description: e.target.value })} placeholder="Ej: Compra de stock (100 g)" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>Monto total (ARS) *</label><input required type="number" min="0.01" step="any" className={inputCls} value={debtForm.amount} onChange={(e) => setDebtForm({ ...debtForm, amount: e.target.value })} /></div>
                <div><label className={labelCls}>Fecha *</label><input required type="date" className={inputCls} value={debtForm.date} onChange={(e) => setDebtForm({ ...debtForm, date: e.target.value })} /></div>
              </div>
              <button disabled={saving} className={`${primaryBtn} w-full`}>{saving ? "Guardando…" : "Cargar deuda"}</button>
            </form>
          </Modal>

          <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Registrar pago">
            <form onSubmit={submitPayment} className="space-y-4">
              <p className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">{payFor?.description} · quedan <b>{payFor ? money(balanceOf(payFor)) : ""}</b></p>
              <div><label className={labelCls}>Monto a pagar *</label><input required type="number" min="0.01" step="any" className={inputCls} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} placeholder={payFor ? `Hasta ${money(balanceOf(payFor))}` : ""} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>Medio de pago *</label>
                  <select className={inputCls} value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value as "cash" | "transfer" })}>
                    <option value="cash">Efectivo</option><option value="transfer">Transferencia</option>
                  </select>
                </div>
                <div><label className={labelCls}>Fecha *</label><input required type="date" className={inputCls} value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} /></div>
              </div>
              <p className="text-xs text-slate-400">Se descuenta del saldo y se registra como egreso en Movimientos.</p>
              <button disabled={saving} className={`${primaryBtn} w-full`}>{saving ? "Registrando…" : "Registrar pago"}</button>
            </form>
          </Modal>
        </>
      )}
    </div>
  );
}
