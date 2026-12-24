import { useEffect } from "react";
import { useRouter } from "next/router";

export default function FinanzasRedirectPage() {
  const router = useRouter();
  useEffect(() => { router.replace("/movimientos"); }, [router]);
  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center">
      <p className="text-sm text-slate-500">Finanzas ahora es Movimientos…</p>
    </main>
  );
}
