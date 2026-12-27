import { useEffect } from "react";
import { useRouter } from "next/router";
import AdminLayout from "../components/AdminLayout";
import "../src/styles/globals.css";

export default function RootComponent({ Component, pageProps }) {
  const router = useRouter();
  const bare = router.pathname === "/login";

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/service-worker.js").catch(() => {
      // registro opcional: la app funciona igual sin SW
    });
  }, []);

  if (bare) {
    return <Component {...pageProps} />;
  }

  // El layout vive en _app: no se desmonta al cambiar de sección,
  // asi la navegacion es solo del contenido (sin recarga ni flash).
  return (
    <AdminLayout>
      <Component {...pageProps} />
    </AdminLayout>
  );
}
