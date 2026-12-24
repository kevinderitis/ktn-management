# API - KTN Management (REST)

Base URL: `/api`
Formato: JSON. Fechas ISO 8601 (UTC). Montos como string decimal o número seguro en transporte (definido por DTO; internamente Decimal128).
Idioma de mensajes: Español (Argentina).

## Convenciones

- Auth: `Authorization: Bearer <accessToken>`.
- Refresh token en cookie httpOnly + rotación (o body según cliente; se define en implementación, preferencia cookie segura).
- Paginación: `page`, `limit`, respuesta `{ data, meta: { page, limit, total, totalPages } }`.
- Errores: `{ statusCode, message, error, details? }`.
- Validación: DTOs server-side; 400 por datos inválidos.
- Permisos: RBAC por endpoint.

## Auth
- `POST /auth/login` — login (email/password).
- `POST /auth/refresh` — rota refresh token y entrega nuevo access token.
- `POST /auth/logout` — invalida sesión actual.
- `GET /auth/me` — usuario actual + permisos.
- `POST /auth/pwa/pin/verify` — verifica PIN (requiere sesión autenticada; rate limited).
- `POST /auth/pwa/pin/lock` — bloquea sesión PWA.

## Users / Roles (ADMIN)
- `GET /users`
- `POST /users`
- `GET /users/:id`
- `PATCH /users/:id`
- `PATCH /users/:id/status`
- `GET /roles`

## Configuración PWA / Seguridad
- `GET /pwa/config` — configuración del usuario/org.
- `PATCH /pwa/config` — habilitar/deshabilitar PIN, timeout.
- `POST /pwa/pin` — crear/cambiar PIN (requiere password actual o reauth según política).
- `POST /pwa/sessions/revoke` — revocar sesiones PWA activas.

## Pacientes
- `GET /patients` — búsqueda por alias, filtros (status), paginación.
- `POST /patients`
- `GET /patients/:id`
- `PATCH /patients/:id`
- `PATCH /patients/:id/status`
- `GET /patients/:id/history` — operaciones y actividad asociada.

## Productos y lotes
- `GET /products` — filtros, búsqueda, paginación.
- `POST /products`
- `GET /products/:id` — incluye stock actual y resumen.
- `PATCH /products/:id`
- `GET /products/:id/movements` — historial ledger.
- `GET /products/:id/batches`
- `POST /products/:id/batches`
- `PATCH /batches/:id`

## Inventario (ledger)
- `GET /inventory/summary` — stock actual por producto/lote.
- `GET /inventory/movements` — filtros por producto, lote, tipo, fecha.
- `POST /inventory/movements` — crear movimiento manual (IN/OUT/ADJUSTMENT/INITIAL) con motivo.
- `POST /inventory/movements/:id/reverse` — crea reversión (no borra).
- `POST /inventory/consistency-check` — verifica inconsistencias (admin).

## Operaciones autorizadas
- `GET /operations` — filtros por paciente, producto, estado, fecha.
- `POST /operations` — crea operación (PENDING o CONFIRMED según flujo).
- `GET /operations/:id`
- `POST /operations/:id/confirm` — valida autorización y crea movimiento en transacción.
- `POST /operations/:id/cancel`
- `POST /operations/:id/reverse` — revierte operación confirmada y genera reversión de inventario.

## Finanzas
### Ingresos
- `GET /finance/incomes`
- `POST /finance/incomes`
- `GET /finance/incomes/:id`
- `PATCH /finance/incomes/:id`
- `POST /finance/incomes/:id/void` — anula (no elimina).

### Egresos
- `GET /finance/expenses`
- `POST /finance/expenses`
- `GET /finance/expenses/:id`
- `PATCH /finance/expenses/:id`
- `POST /finance/expenses/:id/void`

### Resúmenes
- `GET /finance/summary?from=&to=` — ingresos, egresos, balance, categorías, medios de pago.

## Proveedores
- `GET /suppliers`
- `POST /suppliers`
- `GET /suppliers/:id`
- `PATCH /suppliers/:id`

## Dashboard
- `GET /dashboard/overview?from=&to=` — KPIs generales.
- `GET /dashboard/inventory?from=&to=` — widgets de inventario.
- `GET /dashboard/finance?from=&to=` — widgets financieros.
- `GET /dashboard/activity?limit=` — actividad reciente.

Todos los endpoints del dashboard consultan agregaciones reales en MongoDB.

## Reportes
- `GET /reports/inventory`
- `GET /reports/movements`
- `GET /reports/patients`
- `GET /reports/operations`
- `GET /reports/finance`
- `GET /reports/audit`
- `GET /reports/:type/export?format=csv|xlsx|pdf&...`

## IA
- `POST /ai/chat` — mensaje de texto; devuelve respuesta y/o propuesta de acción.
- `POST /ai/transcribe` — audio -> texto (GPT-Transcribe).
- `POST /ai/confirm` — confirma acción pendiente de escritura.
- `GET /ai/interactions` — historial.

Herramientas internas (ejemplos): `get_inventory_summary`, `get_finance_summary`, `list_recent_movements`, `create_expense_draft`, `create_patient_draft`. Las herramientas de escritura crean borrador/acción pendiente hasta confirmación.

## Documentos
- `POST /documents/upload` (multipart, almacenamiento privado)
- `GET /documents/:id` (acceso autorizado / URL firmada)
- `GET /documents?entityType=&entityId=`

## Auditoría
- `GET /audit` — filtros por entidad, acción, usuario, fecha (solo roles autorizados).

## Salud
- `GET /health` 

## Notas de seguridad API

- Rate limit en login, refresh y verificación de PIN.
- CORS restringido a orígenes conocidos.
- Validación de IDs ObjectId.
- No exponer hashes ni datos sensibles en respuestas.
- Todas las escrituras críticas generan `audit_log`. 
