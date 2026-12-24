# Seguridad - KTN Management

## Objetivos

Proteger datos sensibles de pacientes, integridad contable/inventario y acceso administrativo. La seguridad se aplica en backend (fuente de verdad), con defensa en profundidad.

## Autenticación

- Login con email + contraseña (hash robusto, ej. Argon2id/bcrypt según implementación final; preferencia Argon2id).
- Access token JWT de corta duración.
- Refresh token rotativo, almacenado de forma segura (hash en DB) y revocable.
- Cierre de sesión invalida refresh token/sesión.
- Protección contra brute force: rate limiting y backoff en `/auth/login`.

## Autorización (RBAC)

Roles:
- **ADMIN:** acceso total.
- **ADMINISTRATION:** finanzas y reportes.
- **INVENTORY_MANAGER:** productos e inventario.
- **OPERATOR:** operaciones autorizadas administrativas.
- **VIEWER:** solo lectura.

Reglas:
- Controles de permisos en backend (guards/decorators por endpoint).
- UI oculta acciones no permitidas, pero no es mecanismo de seguridad.
- Principio de mínimo privilegio.

## PWA + PIN (capa adicional)

- PIN de 4 dígitos configurable desde web (Settings -> Seguridad PWA).
- El PIN **no reemplaza** la autenticación.
- Hash de PIN con **Argon2id** + salt.
- Nunca guardar PIN en texto plano.
- Nunca guardar PIN en `localStorage`; no confiar en validación solo frontend.
- Verificación en backend (`POST /auth/pwa/pin/verify`).
- Rate limiting, delays progresivos y bloqueo temporal tras intentos fallidos.
- Timeout de inactividad configurable para re-solicitar PIN.
- Sesiones PWA revocables desde configuración.
- Eventos de seguridad auditados (activación, cambios, fallos, bloqueos, revocaciones).

## Datos sensibles y privacidad

- Recolectar solo información mínima necesaria para fines administrativos legítimos.
- Minimizar exposición de datos de pacientes en listados.
- Control de acceso estricto a fichas y documentos.
- No registrar datos sensibles innecesarios en logs.
- Cifrado en tránsito (HTTPS/TLS). Cifrado en reposo según proveedor (MongoDB Atlas / storage).

## Integridad de inventario y finanzas

- Ledger de inventario inmutable: sin update/delete de movimientos confirmados.
- Correcciones mediante movimientos de reversión/ajuste con motivo.
- Operaciones autorizadas confirmadas: transacción atómica (operación + movimiento).
- Montos financieros con representación decimal segura (sin floats JS).
- No borrado físico de registros históricos críticos.

## Validación y superficie de ataque

- Validación de entrada en todos los endpoints (DTO/schema).
- Sanitización/normalización de strings.
- Protección de IDs (ObjectId válido).
- CORS restringido.
- Headers de seguridad (Helmet).
- Límites de tamaño de payload y archivos.
- Rate limiting global y específico para auth/PIN/AI.

## Documentos

- Almacenamiento privado (no público).
- Acceso mediante autorización backend y URLs firmadas de corta duración.
- Metadatos en DB; binarios fuera de DB.
- Validación de tipo/tamaño de archivo.

## Auditoría

- `audit_logs` inmutable para acciones críticas:
  - auth/sesiones/PIN
  - altas/ediciones/cambios de estado de pacientes
  - movimientos y reversiones de inventario
  - confirmación/reversión de operaciones autorizadas
  - ingresos/egresos/anulaciones
  - cambios de usuarios/roles/configuración
- Registrar actor, acción, entidad, antes/después, timestamp y origen.

## IA

- La IA no accede directo a MongoDB.
- Herramientas backend con permisos y validación.
- Acciones de escritura requieren confirmación explícita del usuario.
- Registrar interacciones y tool calls (sin secretos).
- Manejo de prompt/tool output como datos no confiables.

## Monitoreo y respuesta

- Sentry para errores web/api.
- Logs estructurados con correlación de request.
- Alertas ante fallos repetidos de autenticación/PIN.
- Backups automatizados y pruebas de restauración.

## Checklist antes de producción

- [ ] Variables de entorno seguras configuradas.
- [ ] HTTPS y CORS correcto.
- [ ] Rate limits activos.
- [ ] Roles/permisos verificados.
- [ ] Auditoría en flujos críticos.
- [ ] Backups y restore probados.
- [ ] Sentry operativo.
- [ ] Revisión de exposición de datos sensibles. 
