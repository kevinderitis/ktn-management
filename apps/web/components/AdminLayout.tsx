import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { api, clearSession, getStoredUser, type StoredUser } from "../src/lib/api";
import { getTheme, toggleTheme, type ThemeMode } from "../src/lib/theme";
import AssistantChat from "./AssistantChat";

export type IconName = "home" | "box" | "users" | "swap" | "wallet" | "truck" | "chat";

const MENU: { href: string; label: string; shortLabel?: string; icon: IconName }[] = [
  { href: "/", label: "Inicio", icon: "home" },
  { href: "/productos", label: "Productos", icon: "box" },
  { href: "/pacientes", label: "Pacientes", icon: "users" },
  { href: "/movimientos", label: "Movimientos", icon: "swap" },
  { href: "/finanzas", label: "Finanzas", icon: "wallet" },
  { href: "/proveedores", label: "Proveedores", icon: "truck" },
];

const HAMBURGER_MENU = MENU;

export function Icon({ name, className = "h-6 w-6" }: { name: IconName; className?: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 24 24" className={className} {...common} aria-hidden="true">
      {name === "home" && (<><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>)}
      {name === "box" && (<><path d="M3 8l9-5 9 5v8l-9 5-9-5V8z" /><path d="M3 8l9 5 9-5" /><path d="M12 13v8" /></>)}
      {name === "users" && (<><circle cx="12" cy="8" r="3.5" /><path d="M4.5 20c.8-3.6 3.9-5.5 7.5-5.5s6.7 1.9 7.5 5.5" /></>)}
      {name === "swap" && (<><path d="M4 7h12" /><path d="M13 3.5L16.5 7 13 10.5" /><path d="M20 17H8" /><path d="M11 13.5L7.5 17l3.5 3.5" /></>)}
      {name === "chat" && (<><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.8-.3-4-.9L3 20l1-5.1A8.5 8.5 0 1 1 21 11.5z" /></>)}
      {name === "wallet" && (<><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18" /><circle cx="16.5" cy="14.5" r="1.2" fill="currentColor" stroke="none" /></>)}
      {name === "truck" && (<><path d="M3 7h11v10H3z" /><path d="M14 10h4l3 3v4h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>)}
    </svg>
  );
}

function HamburgerIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      {open ? (<><path d="M6 6l12 12" /><path d="M18 6L6 18" /></>) : (<><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></>)}
    </svg>
  );
}

function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (window.navigator as any).standalone === true;
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<StoredUser | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pinChecked, setPinChecked] = useState(false);
  const [pinRequired, setPinRequired] = useState(false);
  const [pinEnabled, setPinEnabled] = useState(false);
  const [mustSetupPin, setMustSetupPin] = useState(false);
  const [pinValue, setPinValue] = useState("");
  const [pinConfirmValue, setPinConfirmValue] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinLoading, setPinLoading] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantMounted, setAssistantMounted] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>("light");
  useEffect(() => { setTheme(getTheme()); }, []);
  const onToggleTheme = () => setTheme(toggleTheme());

  useEffect(() => { setMenuOpen(false); }, [router.pathname]);

  // Ancla el layout y la barra inferior al viewport visual real (iOS PWA):
  // evita que queden "subidos" hasta que un scroll fuerza un relayout.
  useEffect(() => {
    const syncViewport = () => {
      const root = document.documentElement;
      const vv = window.visualViewport;
      if (vv) {
        // Solo ajustamos diferencias de safe-area(<100px); el teclado no debe mover el layout.
        const delta = window.innerHeight - vv.offsetTop - vv.height;
        const safeDelta = delta > 0 && delta < 100 ? delta : 0;
        root.style.setProperty("--vv-height", `${window.innerHeight - safeDelta}px`);
        root.style.setProperty("--vv-bottom", `${safeDelta}px`);
      } else {
        root.style.setProperty("--vv-height", `${window.innerHeight}px`);
        root.style.setProperty("--vv-bottom", "0px");
      }
    };
    syncViewport();
    window.visualViewport?.addEventListener("resize", syncViewport);
    window.visualViewport?.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewport);
    return () => {
      window.visualViewport?.removeEventListener("resize", syncViewport);
      window.visualViewport?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
    };
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("accessToken");
    const stored = getStoredUser();
    if (!token || !stored) {
      router.replace("/login");
      return;
    }
    setUser(stored);

    let cancelled = false;
    (async () => {
      try {
        const profile = await api.get<{ pwaPinEnabled: boolean }>("/api/auth/profile");
        if (cancelled) return;
        const enabled = !!profile.pwaPinEnabled;
        setPinEnabled(enabled);
        if (isStandalonePwa() && !enabled) {
          setMustSetupPin(true);
        } else if (enabled && sessionStorage.getItem("ktn-pin-unlocked") !== "1") {
          setPinRequired(true);
        }
      } catch {
        // apiFetch ya redirige al login ante un 401.
      } finally {
        if (!cancelled) setPinChecked(true);
      }
    })();
    return () => { cancelled = true; };
  }, [router]);

  // Al salir de la app / cambiar de aplicación: volver a pedir PIN obligatoriamente.
  useEffect(() => {
    if (!pinEnabled) return;
    const lock = () => {
      if (document.visibilityState === "hidden") {
        sessionStorage.removeItem("ktn-pin-unlocked");
        setPinValue("");
        setPinError(null);
        setPinRequired(true);
      }
    };
    document.addEventListener("visibilitychange", lock);
    return () => document.removeEventListener("visibilitychange", lock);
  }, [pinEnabled]);

  const logout = () => {
    clearSession();
    setMenuOpen(false);
    router.push("/login");
  };

  const submitUnlock = async (pin: string) => {
    if (pin.length !== 4 || pinLoading) return;
    setPinLoading(true);
    setPinError(null);
    try {
      await api.post("/api/auth/pin/verify", { pin });
      sessionStorage.setItem("ktn-pin-unlocked", "1");
      setPinRequired(false);
      setPinValue("");
    } catch (err: any) {
      setPinError(err.message || "PIN incorrecto");
      setPinValue("");
    } finally {
      setPinLoading(false);
    }
  };

  const unlock = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitUnlock(pinValue);
  };

  const setupPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    if (!/^\d{4}$/.test(pinValue)) { setPinError("El PIN debe ser de 4 dígitos numéricos"); return; }
    if (pinValue !== pinConfirmValue) { setPinError("Los PIN no coinciden"); return; }
    setPinLoading(true);
    try {
      await api.post("/api/auth/pin/set", { pin: pinValue });
      sessionStorage.setItem("ktn-pin-unlocked", "1");
      setPinEnabled(true);
      setMustSetupPin(false);
      setPinValue("");
      setPinConfirmValue("");
    } catch (err: any) {
      setPinError(err.message || "No se pudo guardar el PIN");
    } finally {
      setPinLoading(false);
    }
  };

  const isActive = (href: string) => (href === "/" ? router.pathname === "/" : router.pathname.startsWith(href));

  if (!user || !pinChecked) {
    return (
      <main className="min-h-[var(--vv-height,100dvh)] bg-slate-100 flex items-center justify-center pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="rounded-xl bg-white px-8 py-6 shadow text-slate-600 text-sm">Cargando…</div>
      </main>
    );
  }

  if (mustSetupPin) {
    return (
      <main className="min-h-[var(--vv-height,100dvh)] bg-slate-900 flex items-center justify-center p-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl sm:p-8">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700 text-white">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /><circle cx="12" cy="15.5" r="1.4" fill="currentColor" stroke="none" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-slate-900">Configurá tu PIN</h1>
          <p className="mt-1 text-sm text-slate-500">Para usar la app instalada necesitás un PIN de 4 dígitos. Te lo vamos a pedir cada vez que vuelvas a la app.</p>
          {pinError && <div className="mt-4 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{pinError}</div>}
          <form onSubmit={setupPin} className="mt-5 space-y-3">
            <input
              autoFocus
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              placeholder="PIN (4 dígitos)"
              value={pinValue}
              onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ""))}
              className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-emerald-600"
              aria-label="Nuevo PIN de 4 dígitos"
            />
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              placeholder="Confirmar PIN"
              value={pinConfirmValue}
              onChange={(e) => setPinConfirmValue(e.target.value.replace(/\D/g, ""))}
              className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-emerald-600"
              aria-label="Confirmar PIN"
            />
            <button type="submit" disabled={pinLoading || pinValue.length !== 4 || pinConfirmValue.length !== 4} className="w-full rounded-full bg-emerald-700 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
              {pinLoading ? "Guardando…" : "Guardar PIN y continuar"}
            </button>
          </form>
          <button onClick={logout} className="mt-4 text-sm font-semibold text-slate-500 underline underline-offset-4">Cerrar sesión</button>
        </div>
      </main>
    );
  }

  if (pinRequired) {
    return (
      <main className="min-h-[var(--vv-height,100dvh)] bg-slate-900 flex items-center justify-center p-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl sm:p-8">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700 text-white">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /><circle cx="12" cy="15.5" r="1.4" fill="currentColor" stroke="none" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-slate-900">Ingreso protegido</h1>
          <p className="mt-1 text-sm text-slate-500">Ingresá tu PIN de 4 dígitos para continuar.</p>
          {pinError && <div className="mt-4 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{pinError}</div>}
          <form onSubmit={unlock} className="mt-5 space-y-3">
            <input
              autoFocus
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={4}
              placeholder="••••"
              value={pinValue}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 4);
                setPinValue(v);
                if (v.length === 4) void submitUnlock(v);
              }}
              className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-emerald-600"
              aria-label="PIN de 4 dígitos"
            />
            <button type="submit" disabled={pinLoading || pinValue.length !== 4} className="hidden w-full rounded-full bg-emerald-700 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 sm:block">
              {pinLoading ? "Verificando…" : "Desbloquear"}
            </button>
            <p className="text-xs text-slate-400 sm:hidden">{pinLoading ? "Verificando…" : "Se desbloquea al ingresar el 4° dígito."}</p>
          </form>
          <button onClick={logout} className="mt-4 text-sm font-semibold text-slate-500 underline underline-offset-4">Cerrar sesión</button>
        </div>
      </main>
    );
  }

  const userFullName = `${user.firstName} ${user.lastName}`;
  const userMenuLinks = (
    <>
      <Link href="/perfil" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">{user.firstName?.slice(0, 1)}{user.lastName?.slice(0, 1)}</span>
        Mi perfil
      </Link>
      <button onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-red-600 hover:bg-red-50">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-red-100 text-[11px] font-bold">→</span>
        Cerrar sesión
      </button>
    </>
  );

  return (
    <div className="fixed inset-x-0 top-0 flex h-[var(--vv-height,100dvh)] flex-col overflow-hidden bg-slate-100 font-sans text-slate-900">
      {/* Sidebar escritorio */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-slate-900 pt-[env(safe-area-inset-top)] text-white md:flex">
        <div className="border-b border-white/10 px-6 py-6">
          <p className="text-xl font-bold tracking-tight">KTN Management</p>
        </div>
        <div className="flex-1 px-4 py-6">
          <nav className="space-y-1">
            {MENU.map((item) => (
              <Link key={item.href} href={item.href} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${isActive(item.href) ? "bg-white text-slate-900 shadow" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}>
                <Icon name={item.icon} className="h-5 w-5 shrink-0" />
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="relative border-t border-white/10 px-4 py-4">
          <button
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            className="mb-2 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white"
          >
            {theme === "dark" ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2.5 12H5M19 12h2.5M4.2 19.8 6 18M18 6l1.8-1.8"/></svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 1 0 9.8 9.8Z"/></svg>
            )}
            {theme === "dark" ? "Modo claro" : "Modo oscuro"}
          </button>
          {menuOpen && (
            <div className="absolute inset-x-4 bottom-full mb-2 rounded-2xl bg-white p-1.5 shadow-2xl dark:bg-[#151d2b]">
              {userMenuLinks}
            </div>
          )}
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/10"
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{userFullName}</span>
              <span className="block truncate text-xs text-slate-400">{user.email}</span>
              <span className="mt-0.5 block text-[11px] font-semibold uppercase tracking-wider text-emerald-400">{(user.roleCodes || []).join(", ") || "Sin rol"}</span>
            </span>
            <span className={`shrink-0 text-slate-400 transition-transform ${menuOpen ? "rotate-180" : ""}`}>▾</span>
          </button>
        </div>
      </aside>

      {/* Header mobile con hamburguesa */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] md:hidden">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold leading-tight">KTN Management</p>
          <p className="truncate text-[11px] text-slate-400">{userFullName}</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-transparent text-slate-700 hover:bg-slate-100 active:scale-95 transition dark:text-slate-200"
          >
            {theme === "dark" ? (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2.5 12H5M19 12h2.5M4.2 19.8 6 18M18 6l1.8-1.8"/></svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 1 0 9.8 9.8Z"/></svg>
            )}
          </button>
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="Abrir menú"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-transparent text-slate-900 hover:bg-slate-100 active:scale-95 transition dark:text-slate-100"
          >
            <HamburgerIcon open={menuOpen} />
          </button>
        </div>
      </header>

      {/* Overlay del menú móvil (siempre montado para animar opacidad) */}
      <div
        className={`fixed inset-0 z-40 bg-black/95 transition-opacity duration-300 ease-in-out ${
          menuOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        onClick={() => setMenuOpen(false)}
      />
      {/* Drawer del menú móvil (desliza desde la derecha con transición fluida) */}
      <aside
        className={`fixed inset-y-0 right-0 z-50 w-[50%] max-w-md bg-white shadow-2xl border-l border-slate-200 dark:bg-[#151d2b] dark:border-white/10 flex flex-col transform transition-transform duration-300 ease-in-out ${
          menuOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-white/10">
          <div>
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{userFullName}</p>
            <p className="truncate text-xs text-slate-400 dark:text-slate-500">{user.email}</p>
            <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">{(user.roleCodes || []).join(", ") || "Sin rol"}</p>
          </div>
          <button onClick={() => setMenuOpen(false)} aria-label="Cerrar menú" className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-lg leading-none text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-400 dark:hover:bg-white/20">×</button>
        </div>
        <nav className="flex-1 overflow-y-auto flex flex-col items-start py-2">
          {HAMBURGER_MENU.map((item) => {
            const active = isActive(item.href);
            return (
              <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)} className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium ${active ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" : "text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"}`}>
                <span className={`flex h-8 w-8 items-center justify-center rounded-full ${active ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-400"}`}><Icon name={item.icon} className="h-[18px] w-[18px]" /></span>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-slate-100 px-4 py-3 pb-[env(safe-area-inset-bottom)] dark:border-white/10">
          {userMenuLinks}
        </div>
      </aside>

      <div className="flex min-h-0 flex-1 flex-col md:pl-64">
        <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden px-4 pb-6 pt-5 md:px-8 md:pb-6 md:pt-8">{children}</main>
      </div>

      {/* Botón flotante del Asistente de Katana */}
      {router.pathname !== "/asistente" && (
        <>
          <button
            onClick={() => { setAssistantMounted(true); setAssistantOpen(true); }}
            aria-label="Abrir Asistente de Katana"
            className="fixed bottom-16 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-700 text-white shadow-2xl transition hover:bg-emerald-800 active:scale-95 md:bottom-6 md:right-6"
          >
            <Icon name="chat" className="h-6 w-6" />
          </button>
          {assistantMounted && (
            <div className={assistantOpen ? "fixed inset-0 z-50" : "hidden"}>
              <button aria-label="Cerrar asistente" className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setAssistantOpen(false)} />
              <aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl">
                <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3">
                  <div>
                    <p className="font-bold text-slate-900">Asistente de Katana</p>
                    <p className="text-xs text-slate-400">Escribí o hablá — siempre confirmás antes de guardar.</p>
                  </div>
                  <button onClick={() => setAssistantOpen(false)} aria-label="Cerrar" className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-lg leading-none text-slate-600 hover:bg-slate-200">×</button>
                </div>
                <div className="min-h-0 flex-1">
                  <AssistantChat />
                </div>
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export const inputCls = "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 sm:text-sm";
export const labelCls = "block text-sm font-medium text-slate-700 mb-1.5";
export const cardCls = "rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
export const primaryBtn = "rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50 active:scale-[0.98] transition";
export const dangerBtn = "rounded-full border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 active:scale-[0.98] transition";
export const ghostBtn = "rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 active:scale-[0.98] transition";
