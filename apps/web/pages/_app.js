import { useRouter } from "next/router";
import AdminLayout from "../components/AdminLayout";
import "../src/styles/globals.css";

export default function RootComponent({ Component, pageProps }) {
  const router = useRouter();
  const bare = router.pathname === "/login" || router.pathname === "/finanzas";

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
