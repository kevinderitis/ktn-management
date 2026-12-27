import { useEffect, useState } from "react";
import { cardCls, inputCls, labelCls, primaryBtn } from "../components/AdminLayout";
import Modal from "../components/Modal";
import RowMenu from "../components/RowMenu";
import { api, money, shortDate } from "../src/lib/api";

interface Txn { _id: string; type: "income" | "expense"; description: string; amount: number; date: string; paymentMethod?: "cash" | "transfer"; productId?: string | null; productName?: string; grams?: number; patientId?: string | null; patientName?: string; supplierId?: string | null; supplierName?: string; }
interface Product { _id: string; name: string; stock: number; pricePerGram: number; }
interface Patient { _id: string; name: string; }

const paymentLabel = (method?: string) => (method === "transfer" ? "Transferencia" : method === "cash" ? "Efectivo" : "—");

const emptyForm = { type: "income" as "income" | "expense", paymentMethod: "cash" as "cash" | "transfer", description: "", amount: "", date: "", patientId: "", productId: "", grams: "" };
type Filter = "all" | "income" | "expense";

export default function MovimientosPage() {
  const [items, setItems] = useState<Txn[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [anularFor, setAnularFor] = useState<Txn | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [form, setForm] = useState(emptyForm);

  const load = async () => {
    try {
      const [txns, prods, pats] = await Promise.all([
        api.get<Txn[]>("/api/finance"),
        api.get<Product[]>("/api/products"),
        api.get<Patient[]>("/api/patients"),
      ]);
      setItems(txns); setProducts(prods); setPatients(pats);
    } catch (e: any) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);

  const selectedProduct = products.find((p) => p._id === form.productId) || null;

  // Al ingresar los gramos, el monto se calcula solo: gramos × precio por gramo del producto.
  const handleProductChange = (productId: string) => {
    const product = products.find((p) => p._id === productId) || null;
    const grams = Number(form.grams);
    setForm({
      ...form,
      productId,
      amount: product && grams > 0 ? String(grams * product.pricePerGram) : "",
    });
  };

  const handleGramsChange = (value: string) => {
    const grams = Number(value);
    setForm({
      ...form,
      grams: value,
      amount: selectedProduct && grams > 0 ? String(grams * selectedProduct.pricePerGram) : form.amount,
    });
  };

  const openCreate = () => {
    setError(null);
    setForm({ ...emptyForm, date: new Date().toISOString().slice(0, 10) });
    setOpen(true);
    load();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError(null);
    try {
      const payload: any = {
        type: form.type,
        paymentMethod: form.paymentMethod,
        description: form.description,
        amount: Number(form.amount),
        date: form.date || new Date().toISOString().slice(0, 10),
      };
      if (form.type === "income") {
        if (form.patientId) payload.patientId = form.patientId;
        if (form.productId) { payload.productId = form.productId; payload.grams = Number(form.grams || 0); }
      }
      await api.post("/api/finance", payload);
      setOpen(false);
      await load();
    } catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };

  const confirmRemove = async () => {
    if (!anularFor) return;
    setSaving(true); setError(null);
    try {
      await api.del(`/api/finance/${anularFor._id}`);
      setAnularFor(null);
      await load();
    } catch (e: any) { setError(e.message); setAnularFor(null); } finally { setSaving(false); }
  };

  const income = items.filter((t) => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
  const expense = items.filter((t) => t.type === "expense").reduce((s, t) => s + Number(t.amount), 0);
  const incomeCount = items.filter((t) => t.type === "income").length;
  const expenseCount = items.length - incomeCount;
  const filtered = filter === "all" ? items : items.filter((t) => t.type === filter);

  const filterBtn = (active: boolean, activeCls: string) =>
    `shrink-0 rounded-full border px-4 py-2 text-sm font-semibold shadow-sm transition active:scale-[0.98] ${active ? activeCls : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-3 flex shrink-0 items-start justify-between gap-3 sm:mb-4 sm:items-end">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Movimientos</h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:mt-1 sm:text-sm">{items.length} movimientos registrados.</p>
        </div>
        <button className="shrink-0 rounded-full bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 active:scale-[0.98] transition sm:px-5 sm:py-2.5 sm:text-sm" onClick={openCreate}>+ Nuevo<span className="hidden sm:inline"> movimiento</span></button>
      </header>
      {error && <div className="mb-3 shrink-0 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{error}</div>}

      <section className="mb-3 grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white px-2.5 py-2 shadow-sm sm:rounded-3xl sm:p-5">
          <p className="text-[11px] text-slate-500 sm:text-sm">Ingresos</p>
          <p className="mt-0.5 truncate text-sm font-bold text-emerald-700 sm:mt-1 sm:text-2xl">{money(income)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-2.5 py-2 shadow-sm sm:rounded-3xl sm:p-5">
          <p className="text-[11px] text-slate-500 sm:text-sm">Egresos</p>
          <p className="mt-0.5 truncate text-sm font-bold text-red-600 sm:mt-1 sm:text-2xl">{money(expense)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-2.5 py-2 shadow-sm sm:rounded-3xl sm:p-5">
          <p className="text-[11px] text-slate-500 sm:text-sm">Balance</p>
          <p className="mt-0.5 truncate text-sm font-bold sm:mt-1 sm:text-2xl">{money(income - expense)}</p>
        </div>
      </section>

      <div className="mb-2 shrink-0 sm:mb-3">
        <div className="sm:hidden">
          <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-600" aria-label="Filtrar movimientos">
            <option value="all">Todos ({items.length})</option>
            <option value="income">Ingresos ({incomeCount})</option>
            <option value="expense">Egresos ({expenseCount})</option>
          </select>
        </div>
        <div className="hidden gap-2 overflow-x-auto pb-0.5 sm:flex" role="tablist" aria-label="Filtrar movimientos">
          <button role="tab" aria-selected={filter === "all"} onClick={() => setFilter("all")} className={filterBtn(filter === "all", "border-slate-900 bg-slate-900 text-white")}>Todos ({items.length})</button>
          <button role="tab" aria-selected={filter === "income"} onClick={() => setFilter("income")} className={filterBtn(filter === "income", "border-emerald-700 bg-emerald-700 text-white")}>Ingresos ({incomeCount})</button>
          <button role="tab" aria-selected={filter === "expense"} onClick={() => setFilter("expense")} className={filterBtn(filter === "expense", "border-red-500 bg-red-500 text-white")}>Egresos ({expenseCount})</button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 sm:space-y-3">
        {filtered.map((t) => (
          <div key={t._id} className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm sm:rounded-3xl sm:p-5 sm:gap-3">
            <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
              <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold sm:h-9 sm:w-9 sm:text-base ${t.type === "income" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>{t.type === "income" ? "+" : "−"}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium sm:text-base">{t.description}</p>
                <p className="truncate text-[11px] text-slate-400 sm:text-xs">{[shortDate(t.date), paymentLabel(t.paymentMethod), t.productName, t.grams ? `${t.grams} g` : "", t.patientName, t.supplierName].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <p className={`text-sm font-bold sm:text-base ${t.type === "income" ? "text-emerald-700" : "text-red-600"}`}>{money(t.amount)}</p>
              <RowMenu label={`Acciones de ${t.description}`} actions={[{ label: "Anular movimiento", danger: true, onClick: () => { setError(null); setAnularFor(t); } }]} />
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-400 shadow-sm sm:rounded-3xl sm:py-10">
            {filter === "all" ? "Todavía no hay movimientos. Tocá “+ Nuevo” para cargar el primero." : filter === "income" ? "No hay ingresos registrados." : "No hay egresos registrados."}
          </div>
        )}
      </div>

      <Modal open={!!anularFor} onClose={() => setAnularFor(null)} title="Anular movimiento">
        <div className="space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" /><path d="M6 6l12 12" />
            </svg>
          </div>
          <div className="text-center">
            <p className="font-semibold text-slate-900">¿Seguro que querés anular este movimiento?</p>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              El movimiento deja de contar en los totales y desaparece de la lista.
              {anularFor?.productName && anularFor?.grams ? <> Se devuelven <b>{anularFor.grams} g</b> a <b>{anularFor.productName}</b>.</> : null}
            </p>
          </div>
          {anularFor && (
            <div className="rounded-2xl bg-slate-50 px-4 py-3 text-sm">
              <p className="font-medium text-slate-800">{anularFor.description}</p>
              <p className="mt-0.5 text-xs text-slate-400">{[shortDate(anularFor.date), paymentLabel(anularFor.paymentMethod), anularFor.productName, anularFor.grams ? `${anularFor.grams} g` : "", anularFor.patientName, anularFor.supplierName].filter(Boolean).join(" · ")}</p>
              <p className={`mt-1.5 font-bold ${anularFor.type === "income" ? "text-emerald-700" : "text-red-600"}`}>{anularFor.type === "income" ? "+" : "−"}{money(anularFor.amount)}</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button type="button" onClick={() => setAnularFor(null)} className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 active:scale-[0.98] transition">Cancelar</button>
            <button type="button" onClick={confirmRemove} disabled={saving} className="rounded-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-50 active:scale-[0.98] transition">{saving ? "Anulando…" : "Sí, anular"}</button>
          </div>
        </div>
      </Modal>

      <Modal open={open} onClose={() => setOpen(false)} title="Nuevo movimiento">
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className={labelCls}>Tipo *</label>
            <div className="grid grid-cols-2 gap-2 rounded-full bg-slate-100 p-1">
              <button type="button" onClick={() => setForm({ ...form, type: "income" })} className={`rounded-full py-2.5 text-sm font-bold transition ${form.type === "income" ? "bg-emerald-600 text-white shadow" : "text-slate-600"}`}>Ingreso</button>
              <button type="button" onClick={() => setForm({ ...form, type: "expense", productId: "", grams: "", patientId: "" })} className={`rounded-full py-2.5 text-sm font-bold transition ${form.type === "expense" ? "bg-red-500 text-white shadow" : "text-slate-600"}`}>Egreso</button>
            </div>
          </div>

          <div><label className={labelCls}>Medio de pago *</label>
            <select className={inputCls} value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as "cash" | "transfer" })}>
              <option value="cash">Efectivo</option>
              <option value="transfer">Transferencia</option>
            </select>
          </div>

          {form.type === "income" && (
            <>
              <div><label className={labelCls}>Paciente (compra)</label>
                <select className={inputCls} value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
                  <option value="">Sin paciente</option>
                  {patients.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
              </div>
              <div><label className={labelCls}>Producto</label>
                <select className={inputCls} value={form.productId} onChange={(e) => handleProductChange(e.target.value)}>
                  <option value="">Sin producto (movimiento general)</option>
                  {products.map((p) => <option key={p._id} value={p._id}>{p.name} — {p.stock} g · {money(p.pricePerGram)}/g</option>)}
                </select>
              </div>
              {selectedProduct && (
                <div><label className={labelCls}>Gramos vendidos *</label>
                  <input required type="number" min="0.01" step="any" className={inputCls} value={form.grams} onChange={(e) => handleGramsChange(e.target.value)} placeholder={`Stock disponible: ${selectedProduct.stock} g`} />
                  <p className="mt-1 text-xs text-slate-400">
                    {Number(form.grams) > 0
                      ? `${form.grams} g × ${money(selectedProduct.pricePerGram)}/g = ${money(Number(form.grams) * selectedProduct.pricePerGram)} — se descuentan del stock al guardar.`
                      : `Al guardar se descuentan del stock de ${selectedProduct.name}. El monto se calcula solo: gramos × ${money(selectedProduct.pricePerGram)}/g.`}
                  </p>
                </div>
              )}
            </>
          )}

          <div><label className={labelCls}>Descripción{form.type === "expense" ? " *" : ""}</label><input required={form.type === "expense"} className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder={form.type === "income" ? "Opcional: se genera sola (venta de…)" : "Ej: Alquiler, insumos, servicios…"} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Monto (ARS) *</label><input required type="number" min="0.01" step="any" className={inputCls} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" /></div>
            <div><label className={labelCls}>Fecha *</label><input required type="date" className={inputCls} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
          </div>
          <button disabled={saving} className={`${primaryBtn} w-full`}>{saving ? "Guardando…" : form.type === "income" ? "Registrar ingreso" : "Registrar egreso"}</button>
        </form>
      </Modal>
    </div>
  );
}
