# KTN Management

Plataforma de gestión administrativa para una ONG de cannabis medicinal legalmente constituida en Argentina.

## Objetivo

KTN Management centraliza la administración de la organización, inventario y trazabilidad, pacientes, registros de acceso autorizado, finanzas, proveedores, reportes, usuarios y un asistente con IA. La plataforma está orientada a uso administrativo legítimo y trazable.

## Alcance funcional (MVP en evolución)

- Dashboard ejecutivo con indicadores reales.
- Gestión de productos, lotes y movimientos de inventario (ledger inmutable).
- Gestión de pacientes y operaciones autorizadas.
- Contabilidad administrativa (ingresos y egresos).
- Proveedores y reportes.
- Usuarios, roles y permisos.
- Asistente IA con texto/voz (confirmación obligatoria para escrituras).
- PWA instalable con capa adicional de seguridad por PIN de 4 dígitos.

## Restricciones de dominio (obligatorias)

- No implementar retail comercial de cannabis ni ventas por gramo.
- No proyectar ingresos comerciales derivados de inventario de cannabis.
- Separar contabilidad administrativa de cantidades de inventario.
- Validar autorización aplicable antes de confirmar operaciones autorizadas.
- No eliminar físicamente registros históricos críticos.

## Stack

- **Frontend:** Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, React Hook Form, Zod, TanStack Query, Recharts.
- **Backend:** NestJS, TypeScript, MongoDB, Mongoose, REST API, JWT authentication + refresh token rotation.
- **IA:** OpenAI API, tool calling, GPT-Transcribe (arquitectura preparada para realtime opcional).
- **Infra:** Vercel (web), Render (api), MongoDB Atlas, Sentry, GitHub Actions, almacenamiento privado de objetos.

## Estructura del monorepo

```text
apps/
  api/    # NestJS (API modular monolith)
  web/    # Next.js (PWA administrativa)
packages/
  shared-types/   # Tipos compartidos
  validations/    # Esquemas Zod
```

## Convenciones

- Idioma de la aplicación: **Español (Argentina)**.
- Zona horaria: **America/Argentina/Buenos_Aires**.
- Tipo de datos para dinero: **Decimal128** (nunca floats JS para cálculos).
- TypeScript estricto en todo el repositorio.

## Estado Actual

Fase 1 completada: base del monorepo, arquitectura, diseño, autenticación y permisos.

API corriendo en http://localhost:3001/api

Próximo hito: Fase 2 - Productos e inventario.
