import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { API_BASE } from "../src/lib/api";

export default function LoginPage() {
  const [email, setEmail] = useState("admin@ktn.local");
  const [password, setPassword] = useState("Admin12345!");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (localStorage.getItem("accessToken")) {
      router.replace("/");
    }
  }, [router]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.message || "Credenciales inválidas");
        setLoading(false);
        return;
      }

      localStorage.setItem("accessToken", data.accessToken);
      localStorage.setItem("user", JSON.stringify(data.user));
      sessionStorage.removeItem("ktn-pin-unlocked");
      router.push("/");
    } catch (err) {
      setError("Error de conexión. ¿Está corriendo la API en el puerto 3001?");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-background text-foreground p-4 flex items-center justify-center">
      <div className="w-full max-w-md bg-card text-card-foreground rounded-lg shadow-xl p-8 border">
        <h2 className="text-2xl font-bold text-center mb-6">Iniciar Sesión KTN</h2>
        {error && (
          <div className="mb-4 p-3 rounded-md bg-red-100 text-red-800 text-sm">
            {error}
          </div>
        )}
        <form onSubmit={login} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-2">Correo Electrónico</label>
            <input
              placeholder="admin@ktn.local"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-input bg-background py-3 px-4 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Contraseña</label>
            <input
              type="password"
              placeholder="Admin12345!"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-input bg-background py-3 px-4 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-md bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
            disabled={loading}
          >
            {loading ? "Iniciando..." : "Ingresar"}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Usuario de prueba: admin@ktn.local / Admin12345!
        </p>
      </div>
    </main>
  );
}
