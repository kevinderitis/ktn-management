import { useEffect, useState } from "react";
import { cardCls, inputCls, labelCls, primaryBtn } from "../components/AdminLayout";
import Modal from "../components/Modal";
import RowMenu from "../components/RowMenu";
import { api, money } from "../src/lib/api";

interface Product { _id: string; name: string; stock: number; pricePerGram: number; }

export default function ProductosPage() {
  const [items, setItems] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [stockFor, setStockFor] = useState<Product | null>(null);
  const [deleteFor, setDeleteFor] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: "", stock: "", pricePerGram: "" });
  const [addGrams, setAddGrams] = useState("");

  const load = async () => { try { setItems(await api.get<Product[]>("/api/products")); } catch (e: any) { setError(e.message); } };
  useEffect(() => { load(); }, []);

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError(null);
    try {
      await api.post("/api/products", { name: form.name, stock: Number(form.stock || 0), pricePerGram: Number(form.pricePerGram) });
      setForm({ name: "", stock: "", pricePerGram: "" }); setCreateOpen(false); await load();
    } catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };

  const submitStock = async (e: React.FormEvent) => {
    e.preventDefault(); if (!stockFor) return; setSaving(true); setError(null);
    try {
      await api.post(`/api/products/${stockFor._id}/add-stock`, { amount: Number(addGrams) });
      setStockFor(null); setAddGrams(""); await load();
    } catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };

  const confirmRemove = async () => {
    if (!deleteFor) return;
    setSaving(true); setError(null);
    try {
      await api.del(`/api/products/${deleteFor._id}`);
      setDeleteFor(null);
      await load();
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  };

  const filtered = items.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-4 flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Productos</h1>
          <p className="mt-1 text-sm text-slate-500">{items.length} productos · stock medido en gramos.</p>
        </div>
        <button className={`${primaryBtn} w-full sm:w-auto`} onClick={() => { setError(null); setCreateOpen(true); }}>+ Nuevo producto</button>
      </header>
      {error && <div className="mb-3 shrink-0 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{error}</div>}

      <input className="mb-3 w-full shrink-0 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 sm:max-w-sm" placeholder="Buscar producto…" value={search} onChange={(e) => setSearch(e.target.value)} />

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {filtered.map((p) => (
          <div key={p._id} className={`${cardCls} flex flex-wrap items-center justify-between gap-3`}>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold">{p.name}</p>
              <p className="text-xs text-slate-400">{money(p.pricePerGram)} / gramo</p>
            </div>
            <div className="flex items-center gap-1 sm:gap-3">
              <div className="text-right">
                <p className="text-lg font-bold leading-tight">{p.stock} <span className="text-xs font-medium text-slate-400">g</span></p>
                <p className="text-[11px] text-slate-400">stock</p>
              </div>
              <RowMenu
                label={`Acciones de ${p.name}`}
                actions={[
                  { label: "+ Sumar stock", onClick: () => { setError(null); setStockFor(p); setAddGrams(""); } },
                  { label: "Eliminar producto", danger: true, onClick: () => { setError(null); setDeleteFor(p); } },
                ]}
              />
            </div>
          </div>
        ))}
        {filtered.length === 0 && <div className={`${cardCls} py-10 text-center text-sm text-slate-400`}>No hay productos. Tocá “+ Nuevo producto” para crear el primero.</div>}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Nuevo producto">
        <form onSubmit={submitCreate} className="space-y-4">
          <div><label className={labelCls}>Nombre *</label><input required autoFocus className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Fancy" /></div>
          <div><label className={labelCls}>Stock inicial (gramos) *</label><input required type="number" min="0" step="any" className={inputCls} value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} placeholder="Ej: 100" /></div>
          <div><label className={labelCls}>Precio por gramo (ARS) *</label><input required type="number" min="0" step="any" className={inputCls} value={form.pricePerGram} onChange={(e) => setForm({ ...form, pricePerGram: e.target.value })} placeholder="Ej: 250" /></div>
          <button disabled={saving} className={`${primaryBtn} w-full`}>{saving ? "Guardando…" : "Crear producto"}</button>
        </form>
      </Modal>

      <Modal open={!!deleteFor} onClose={() => setDeleteFor(null)} title="Eliminar producto">
        <div className="space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h16" /><path d="M10 7V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v2" /><path d="M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" /><path d="M10 11v6" /><path d="M14 11v6" />
            </svg>
          </div>
          <div className="text-center">
            <p className="font-semibold text-slate-900">¿Seguro que querés eliminar “{deleteFor?.name}” por completo?</p>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Esta acción es permanente: el producto se elimina y <b>no lo vas a tener más</b> en tu inventario
              {deleteFor ? <> (stock actual: <b>{deleteFor.stock} g</b>)</> : null}.
              Los movimientos históricos que lo mencionan se conservan con su nombre.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button type="button" onClick={() => setDeleteFor(null)} className="rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 active:scale-[0.98] transition">Cancelar</button>
            <button type="button" onClick={confirmRemove} disabled={saving} className="rounded-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-50 active:scale-[0.98] transition">{saving ? "Eliminando…" : "Sí, eliminar"}</button>
          </div>
        </div>
      </Modal>

      <Modal open={!!stockFor} onClose={() => setStockFor(null)} title={stockFor ? `Sumar stock a ${stockFor.name}` : "Sumar stock"}>
        <form onSubmit={submitStock} className="space-y-4">
          <p className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Stock actual: <b>{stockFor?.stock} g</b> · {stockFor ? money(stockFor.pricePerGram) : ""}/g</p>
          <div><label className={labelCls}>Gramos a sumar *</label><input required autoFocus type="number" min="0.01" step="any" className={inputCls} value={addGrams} onChange={(e) => setAddGrams(e.target.value)} placeholder="Ej: 50" /></div>
          <button disabled={saving} className={`${primaryBtn} w-full`}>{saving ? "Sumando…" : "Sumar al stock"}</button>
        </form>
      </Modal>
    </div>
  );
}
