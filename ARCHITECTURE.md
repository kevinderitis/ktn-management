# Arquitectura - KTN Management

## 1. Visión general

KTN Management se implementa como un **monorepo** con un **backend monolítico modular** (NestJS) y un **frontend** (Next.js). La arquitectura prioriza trazabilidad, seguridad, mantenibilidad y separación clara entre dominios.

## 2. Principios

- **Dominio primero:** inventario, operaciones autorizadas y finanzas son dominios separados.
- **Trazabilidad inmutable:** movimientos de inventario y auditoría no se editan ni eliminan físicamente.
- **Seguridad por defecto:** autenticación JWT + refresh rotation, RBAC en backend, validación estricta.
- **Fuente de verdad en DB:** dashboard y reportes consultan datos reales agregados.
- **TypeScript estricto:** contratos compartidos y validaciones reutilizables.

## 3. Estructura

```text
apps/
  web/                  # Next.js App Router
    src/
      app/              # Rutas (auth, dashboard, módulos)
      components/       # UI reusable (shadcn + custom)
      features/         # Componentes por dominio
      lib/              # API client, auth, utils
      hooks/
      styles/
  api/                  # NestJS
    src/
      common/           # guards, decorators, filters, pipes, utils
      config/
      modules/
        auth/
        users/
        patients/
        products/
        inventory/
        operations/     # operaciones autorizadas
        finance/
        suppliers/
        reports/
        dashboard/
        ai/
        pwa/
        audit/
        documents/
packages/
  shared-types/         # Tipos/DTO contracts compartidos
  validations/          # Esquemas Zod
```

## 4. Backend (NestJS modular monolith)

### Módulos
- **auth:** login, refresh rotation, logout, sesiones, PIN PWA (verificación).
- **users:** usuarios, roles, perfil, configuración de seguridad PWA.
- **patients:** ABM y consulta de pacientes (datos mínimos necesarios).
- **products:** catálogo de productos y lotes.
- **inventory:** ledger de movimientos, stock calculado, checks de consistencia.
- **operations:** registros de acceso autorizado; crea movimiento de inventario en transacción.
- **finance:** ingresos, egresos, categorías, resúmenes contables.
- **suppliers:** proveedores y actividad asociada.
- **reports:** agregaciones y exportaciones (CSV/XLSX/PDF).
- **dashboard:** endpoints agregados para KPIs y widgets.
- **ai:** orquestación de asistente, tool calling, confirmaciones de escritura.
- **pwa:** configuración PWA/PIN, revocación de sesiones.
- **audit:** registro inmutable de eventos.
- **documents:** metadatos y acceso a almacenamiento privado.

### Capas por módulo
- `controller` (HTTP, validación)
- `service` (reglas de negocio)
- `repository`/modelos Mongoose (acceso a datos)
- DTOs + validación (class-validator/Zod según capa compartida)

## 5. Frontend (Next.js)

- **App Router** con rutas protegidas.
- **TanStack Query** para fetching/caching.
- **React Hook Form + Zod** para formularios.
- **shadcn/ui** como base de componentes.
- **Layout** tipo SaaS: sidebar, topbar, breadcrumbs, filtros globales.
- **PWA**: manifest + service worker + pantalla de PIN.

## 6. Modelo de datos y consistencia

- MongoDB + Mongoose.
- Transacciones para operaciones que afectan múltiples colecciones (ej. operación autorizada + movimiento de inventario).
- Montos financieros como `Decimal128`/representación decimal segura (nunca floats JS para cálculos).
- Cantidades de inventario con soporte decimal (unidad definida por producto).

## 7. Integración IA

Flujo:
1. Usuario envía texto o audio.
2. Audio (si aplica) -> transcripción (GPT-Transcribe).
3. Mensaje + contexto -> OpenAI con tool calling.
4. Backend ejecuta herramienta solicitada (con permisos y validación).
5. Si la acción escribe datos: se solicita confirmación explícita.
6. Se persiste resultado y se registra en `AIInteraction`/`AuditLog`.

La IA **no** accede directo a MongoDB. Solo usa herramientas backend tipadas.

## 8. PWA y PIN

- PIN de 4 dígitos configurable desde web (Settings -> Seguridad PWA).
- Hash con **Argon2id** en backend.
- Rate limiting, delays progresivos y bloqueo temporal ante fallos.
- Sesiones PWA revocables.
- PIN como capa adicional (nunca reemplaza autenticación).

## 9. Observabilidad y operación

- Sentry en web y api.
- Logs estructurados.
- GitHub Actions: lint, typecheck, test, build.
- Backups automatizados de MongoDB (Atlas + política operativa).

## 10. Decisiones clave

- **Monolito modular** para velocidad de desarrollo y coherencia transaccional.
- **Ledger de inventario** para auditoría y reconstrucción de stock.
- **Separación finanzas/inventario** para cumplir restricciones del dominio.
- **RBAC server-side** como control real (UI solo refleja permisos). 
