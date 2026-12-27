import { useEffect, useState } from "react";
import { cardCls, dangerBtn, inputCls, labelCls, primaryBtn } from "../components/AdminLayout";
import { api, shortDate, type StoredUser } from "../src/lib/api";

interface Profile extends StoredUser {
  pwaPinEnabled: boolean;
  status?: boolean;
  createdAt?: string | null;
  registrationDate?: string | null;
}

const pinInputProps = {
  type: "password" as const,
  inputMode: "numeric" as const,
  autoComplete: "off",
  maxLength: 4,
};

function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (window.navigator as any).standalone === true;
}

export default function PerfilPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [disablePin, setDisablePin] = useState("");
  const [standalone, setStandalone] = useState(false);

  useEffect(() => { setStandalone(isStandalonePwa()); }, []);

  useEffect(() => {
    (async () => {
      try {
        setProfile(await api.get<Profile>("/api/auth/profile"));
      } catch (e: any) {
        setError(e.message || "Error al cargar el perfil");
      }
    })();
  }, []);

  const digitsOnly = (v: string) => v.replace(/\D/g, "");

  const submitSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setOk(null);
    if (!/^\d{4}$/.test(newPin)) { setError("El PIN debe ser de 4 dígitos numéricos"); return; }
    if (newPin !== confirmPin) { setError("Los PIN no coinciden"); return; }
    setSaving(true);
    try {
      await api.post("/api/auth/pin/set", profile?.pwaPinEnabled ? { pin: newPin, currentPin } : { pin: newPin });
      sessionStorage.setItem("ktn-pin-unlocked", "1");
      setProfile((p) => (p ? { ...p, pwaPinEnabled: true } : p));
      setCurrentPin(""); setNewPin(""); setConfirmPin("");
      setOk(profile?.pwaPinEnabled ? "PIN actualizado correctamente." : "PIN configurado. Se te va a pedir al ingresar a la app.");
    } catch (err: any) {
      setError(err.message || "No se pudo guardar el PIN");
    } finally { setSaving(false); }
  };

  const submitDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setOk(null);
    setSaving(true);
    try {
      await api.post("/api/auth/pin/disable", { pin: disablePin });
      sessionStorage.removeItem("ktn-pin-unlocked");
      setProfile((p) => (p ? { ...p, pwaPinEnabled: false } : p));
      setDisablePin("");
      setOk("PIN desactivado. Ya no se va a pedir al ingresar.");
    } catch (err: any) {
      setError(err.message || "No se pudo desactivar el PIN");
    } finally { setSaving(false); }
  };

  return (
    <div className="h-full min-h-0 overflow-y-auto pr-1">
      <header className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Mi perfil</h1>
        <p className="mt-1 text-sm text-slate-500">Tus datos y la seguridad de ingreso a la app.</p>
      </header>

      {error && <div className="mb-4 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">{error}</div>}
      {ok && <div className="mb-4 rounded-2xl bg-emerald-100 px-4 py-3 text-sm text-emerald-800">{ok}</div>}
      {!profile && !error && <p className="text-sm text-slate-500">Cargando perfil…</p>}

      {profile && (
        <>
          <section className={`${cardCls} mb-4`}>
            <div className="flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-slate-900 text-lg font-bold text-white">
                {profile.firstName?.slice(0, 1)}{profile.lastName?.slice(0, 1)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-lg font-bold">{profile.firstName} {profile.lastName}</p>
                <p className="truncate text-sm text-slate-500">{profile.email}</p>
                <p className="mt-0.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">{(profile.roleCodes || []).join(", ") || "Sin rol"}</p>
              </div>
            </div>
            <dl className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
              <div><dt className="text-slate-400">Estado</dt><dd className="font-medium">{profile.status === false ? "Inactivo" : "Activo"}</dd></div>
              <div><dt className="text-slate-400">Miembro desde</dt><dd className="font-medium">{shortDate(profile.createdAt || profile.registrationDate)}</dd></div>
              <div className="sm:col-span-2">
                <dt className="text-slate-400">Permisos</dt>
                <dd className="mt-1.5 flex flex-wrap gap-1.5">
                  {(profile.permissions || []).length === 0 && <span className="text-slate-400">Sin permisos asignados</span>}
                  {(profile.permissions || []).map((perm) => (
                    <span key={perm} className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">{perm}</span>
                  ))}
                </dd>
              </div>
            </dl>
          </section>

          <section className={`${cardCls} mb-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">PIN de ingreso</h2>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${profile.pwaPinEnabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"}`}>
                {profile.pwaPinEnabled ? "PIN activo" : "PIN desactivado"}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Con el PIN activo, cada vez que ingreses a la app (por ejemplo desde la PWA instalada) se te va a pedir el PIN de 4 dígitos después de iniciar sesión. Tras 5 intentos fallidos, la cuenta se bloquea por 15 minutos.
            </p>

            <form onSubmit={submitSetPin} className="mt-5 space-y-4 border-t border-slate-100 pt-5">
              <h3 className="text-sm font-semibold">{profile.pwaPinEnabled ? "Cambiar PIN" : "Configurar PIN"}</h3>
              {profile.pwaPinEnabled && (
                <div><label className={labelCls}>PIN actual *</label><input {...pinInputProps} required className={inputCls} value={currentPin} onChange={(e) => setCurrentPin(digitsOnly(e.target.value))} placeholder="••••" /></div>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div><label className={labelCls}>Nuevo PIN (4 dígitos) *</label><input {...pinInputProps} required className={inputCls} value={newPin} onChange={(e) => setNewPin(digitsOnly(e.target.value))} placeholder="••••" /></div>
                <div><label className={labelCls}>Confirmar nuevo PIN *</label><input {...pinInputProps} required className={inputCls} value={confirmPin} onChange={(e) => setConfirmPin(digitsOnly(e.target.value))} placeholder="••••" /></div>
              </div>
              <button disabled={saving} className={`${primaryBtn} w-full sm:w-auto`}>{saving ? "Guardando…" : profile.pwaPinEnabled ? "Actualizar PIN" : "Activar PIN"}</button>
            </form>

            {profile.pwaPinEnabled && !standalone && (
              <form onSubmit={submitDisable} className="mt-6 space-y-4 border-t border-slate-100 pt-5">
                <h3 className="text-sm font-semibold text-red-700">Quitar el PIN</h3>
                <div><label className={labelCls}>PIN actual *</label><input {...pinInputProps} required className={inputCls} value={disablePin} onChange={(e) => setDisablePin(digitsOnly(e.target.value))} placeholder="••••" /></div>
                <button disabled={saving} className={`${dangerBtn} px-5 py-2.5 text-sm`}>{saving ? "Procesando…" : "Desactivar PIN"}</button>
              </form>
            )}
            {profile.pwaPinEnabled && standalone && (
              <p className="mt-6 border-t border-slate-100 pt-5 text-sm text-slate-500">El PIN es obligatorio mientras uses la app instalada (PWA).</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
