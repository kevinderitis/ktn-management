import { useEffect, useRef, useState } from "react";

export interface RowAction {
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export default function RowMenu({ actions, label = "Acciones del registro" }: { actions: RowAction[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const onScrollOrResize = () => setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open]);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      const right = Math.max(8, window.innerWidth - r.right);
      const estimatedHeight = actions.length * 44 + 16;
      const spaceBelow = window.innerHeight - r.bottom;
      const spaceAbove = r.top;
      if (spaceBelow < estimatedHeight + 12 && spaceAbove > spaceBelow) {
        setPos({ bottom: window.innerHeight - r.top + 6, right });
      } else {
        setPos({ top: r.bottom + 6, right });
      }
    }
    setOpen((v) => !v);
  };

  return (
    <span ref={wrapRef} className="relative inline-flex shrink-0">
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold leading-none text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 active:scale-95"
      >
        ⋮
      </button>
      {open && pos && (
        <span
          role="menu"
          style={{ position: "fixed", top: pos.top, bottom: pos.bottom, right: pos.right, zIndex: 60 }}
          className="block min-w-[210px] rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl"
        >
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              disabled={action.disabled}
              onClick={(e) => { e.stopPropagation(); setOpen(false); action.onClick(); }}
              className={`block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                action.danger ? "text-red-600 hover:bg-red-50" : "text-slate-800 hover:bg-slate-100"
              }`}
            >
              {action.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
