import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { cardCls, ghostBtn, inputCls, labelCls, primaryBtn } from "../../components/AdminLayout";
import Modal from "../../components/Modal";
import RowMenu from "../../components/RowMenu";
import { api, money, shortDate } from "../../src/lib/api";

interface Supplier { _id: string; name: string; contact?: string; notes?: string; }
interface Debt { _id: string; supplierId: string; supplierName: string; description: string; amount: number; paidAmount: number; status: string; date: string; }
interface PaymentForm { debtId: string; amount: string; paymentMethod: "cash" | "transfer"; date: string; }

const balanceOf = (d: Debt) => Math.max(0, Number(d.amount) - Number(d.paidAmount || 0));

export default function ProveedoresPage() {
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [supplierOpen, setSupplierOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState({ name: "", contact: "", notes: "" });

  const [debtOpen, setDebtOpen] = useState(false);
  const [debtForm, setDebtForm] = useState({ supplierId: "", description: "", amount: "", date: "" });

  const [bajaFor, setBajaFor] = useState<Supplier | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState<PaymentForm>({ debtId: "", amount: "", paymentMethod: "cash", date: "" });

  const load = async () => {
    try {
      const [sups, ds] = await Promise.all([api.get<Supplier[]>("/api/suppliers"), api.get<Debt[]>("/api/debts")]);
      setSuppliers(sups); setDebts(ds);
    } catch (e: any) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);

  const pendingBySupplier = new Map<string, number>();
  for (const d of debts) pendingBySupplier.set(d.supplierId, (pendingBySupplier.get(d.supplierId) || 0) + balanceOf(d));
  const totalPending = debts.reduce((s, d) => s + balanceOf(d), 0);
  const pendingDebts = debts.filter((d) => balanceOf(d) > 0);
  const selectedDebt = debts.find((d) => d._id === payForm.debtId) || null;

  const openCreateSupplier = () => { setError(null); setSupplierForm({ name: "", contact: "", notes: "" }); setSupplierOpen(true); };
  const openCreateDebt = (supplierId = "") => { setError(null); setDebtForm({ supplierId, description: "", amount: "", date: new Date().toISOString().slice(0, 10) }); setDebtOpen(true); };
  const openPay = (debtId = "") => {
    setError(null);
    const target = debts.find((d) => d._id === debtId) || pendingDebts[0];
    setPayForm({ debtId: target?._id || "", amount: "", paymentMethod: "cash", date: new Date().toISOString().slice(0, 10) });
    setPayOpen(true);
  };

  const submitSupplier = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError(null);
    try { await api.post("/api/suppliers", supplierForm); setSupplierOpen(false); await load(); }
    catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };

  const submitDebt = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError(null);
    try { await api.post("/api/debts", { ...debtForm, amount: Number(debtForm.amount) }); setDebtOpen(false); await load(); }
    catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError(null);
    try {
      await api.post(`/api/debts/${payForm.debtId}/payments`, { amount: Number(payForm.amount), paymentMethod: payForm.paymentMethod, date: payForm.date });
      setPayOpen(false); await load();
    } catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };

  const confirmRemove = async () => {
    if (!bajaFor) return;
    setSaving(true); setError(null);
    try {
      await api.del(`/api/suppliers/${bajaFor._id}`);
      setBajaFor(null);
      await load();
    } catch (e: any) { setError(e.message); setBajaFor(null); } finally { setSaving(false); }
  };

  const filtered = suppliers.filter((s) => `${s.name} ${s.contact || ""}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-4 shrink-0 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Proveedores</h1>
          <p className="mt-1 text-sm text-slate-500">{suppliers.length} proveedores · deuda pendiente total: <b className={totalPending > 0 ? "text-red-600" : "text-emerald-700"}>{money(totalPending)}</b></p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button className={`${ghostBtn} flex-1 sm:flex-none`} onClick={() => openCreateDebt()}>+ Nueva deuda</button>
          <button className={`${primaryBtn} flex-1 sm:flex-none`} onClick={openCreateSupplier}>+ Nuevo proveedor</button>
        </div>
      </header>
      {error && <div className="mb-3 shrink-0 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{error}</div>}

      <input className="mb-3 w-full shrink-0 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 sm:max-w-sm" placeholder="Buscar proveedor…" value={search} onChange={(e) => setSearch(e.target.value)} />

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {filtered.map((s) => {
          const pending = pendingBySupplier.get(s._id) || 0;
          return (
            <div key={s._id} className={`${cardCls} flex flex-wrap items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className="truncate text-base font-semibold">{s.name}</p>
                <p className="truncate text-xs text-slate-400">{[s.contact, s.notes].filter(Boolean).join(" · ") || "Sin contacto cargado"}</p>
              </div>
              <div className="flex items-center gap-1 sm:gap-3">
                <span className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${pending > 0 ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-800"}`}>
                  <span className={`h-2 w-2 rounded-full ${pending > 0 ? "bg-red-500" : "bg-emerald-500"}`} />
                  {pending > 0 ? `Debe ${money(pending)}` : "Sin deuda"}
                </span>
                <RowMenu
                  label={`Acciones de ${s.name}`}
                  actions={[
                    { label: "Ver deudas", onClick: () => router.push(`/proveedores/${s._id}`) },
                    { label: "+ Nueva deuda", onClick: () => openCreateDebt(s._id) },
                    { label: "Registrar pago", disabled: pending <= 0, onClick: () => openPay(pendingDebts.find((d) => d.supplierId === s._id)?._id || "") },
                    { label: "Dar de baja", danger: true, onClick: () => { setError(null); setBajaFor(s); } },
                  ]}
                />
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && <div className={`${cardCls} py-10 text-center text-sm text-slate-400`}>No hay proveedores. Creá el primero con “+ Nuevo proveedor”.</div>}
      </div>

      <Modal open={!!bajaFor} onClose={() => setBajaFor(null)} title="Dar de baja proveedor">
        <div className="space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 7h11v10H3z" /><path d="M14 10h4l3 3v4h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /><path d="M6 4l12 14" />
            </svg>
          </div>
          <div className="text-center">
            <p className="font-semibold text-slate-900">¿Seguro que querés dar de baja a “{bajaFor?.name}”?</p>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              El proveedor deja de aparecer en la lista. Si tiene deuda pendiente, la baja se bloquea hasta que la saldes: registrá los pagos primero.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button type="button" onClick={() => setBajaFor(null)} className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 active:scale-[0.98] transition">Cancelar</button>
            <button type="button" onClick={confirmRemove} disabled={saving} className="rounded-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-50 active:scale-[0.98] transition">{saving ? "Dando de baja…" : "Sí, dar de baja"}</button>
          </div>
        </div>
      </Modal>

      <Modal open={supplierOpen} onClose={() => setSupplierOpen(false)} title="Nuevo proveedor">
        <form onSubmit={submitSupplier} className="space-y-4">
          <div><label className={labelCls}>Nombre *</label><input required autoFocus className={inputCls} value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} placeholder="Ej: Cultivo Sur SRL" /></div>
          <div><label className={labelCls}>Contacto</label><input className={inputCls} value={supplierForm.contact} onChange={(e) => setSupplierForm({ ...supplierForm, contact: e.target.value })} placeholder="Teléfono o email (opcional)" /></div>
          <div><label className={labelCls}>Notas</label><input className={inputCls} value={supplierForm.notes} onChange={(e) => setSupplierForm({ ...supplierForm, notes: e.target.value })} /></div>
          <button disabled={saving} className={`${primaryBtn} w-full`}>{saving ? "Guardando…" : "Crear proveedor"}</button>
        </form>
      </Modal>

      <Modal open={debtOpen} onClose={() => setDebtOpen(false)} title="Nueva deuda">
        <form onSubmit={submitDebt} className="space-y-4">
          <div><label className={labelCls}>Proveedor *</label>
            <select required className={inputCls} value={debtForm.supplierId} onChange={(e) => setDebtForm({ ...debtForm, supplierId: e.target.value })}>
              <option value="">Seleccioná un proveedor…</option>
              {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
          </div>
          <div><label className={labelCls}>Concepto</label><input className={inputCls} value={debtForm.description} onChange={(e) => setDebtForm({ ...debtForm, description: e.target.value })} placeholder="Ej: Compra de stock (100 g)" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Monto total (ARS) *</label><input required type="number" min="0.01" step="any" className={inputCls} value={debtForm.amount} onChange={(e) => setDebtForm({ ...debtForm, amount: e.target.value })} /></div>
            <div><label className={labelCls}>Fecha *</label><input required type="date" className={inputCls} value={debtForm.date} onChange={(e) => setDebtForm({ ...debtForm, date: e.target.value })} /></div>
          </div>
          <p className="text-xs text-slate-400">Queda registrada como deuda pendiente con ese proveedor. Cuando le pagues, registrá el pago desde Proveedores y se descuenta del saldo.</p>
          <button disabled={saving} className={`${primaryBtn} w-full`}>{saving ? "Guardando…" : "Cargar deuda"}</button>
        </form>
      </Modal>

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Registrar pago a proveedor">
        <form onSubmit={submitPayment} className="space-y-4">
          <div><label className={labelCls}>Deuda a pagar *</label>
            <select required className={inputCls} value={payForm.debtId} onChange={(e) => setPayForm({ ...payForm, debtId: e.target.value, amount: "" })}>
              {pendingDebts.length === 0 && <option value="">Sin deudas pendientes</option>}
              {pendingDebts.map((d) => <option key={d._id} value={d._id}>{d.supplierName} — {d.description} · quedan {money(balanceOf(d))}</option>)}
            </select>
          </div>
          <div><label className={labelCls}>Monto a pagar *</label><input required type="number" min="0.01" step="any" className={inputCls} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} placeholder={selectedDebt ? `Hasta ${money(balanceOf(selectedDebt))}` : "0"} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Medio de pago *</label>
              <select className={inputCls} value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value as "cash" | "transfer" })}>
                <option value="cash">Efectivo</option><option value="transfer">Transferencia</option>
              </select>
            </div>
            <div><label className={labelCls}>Fecha *</label><input required type="date" className={inputCls} value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} /></div>
          </div>
          <p className="text-xs text-slate-400">Se descuenta del saldo de la deuda y se registra como egreso en Movimientos.</p>
          <button disabled={saving || !payForm.debtId} className={`${primaryBtn} w-full`}>{saving ? "Registrando…" : "Registrar pago"}</button>
        </form>
      </Modal>
    </div>
  );
}
