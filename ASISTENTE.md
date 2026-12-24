# Asistente de Katana — OpenAI + Voice + Function Calling

Asistente conversacional integrado a KTN Management (`/asistente` y botón flotante en toda la app). Permite gestionar la aplicación con lenguaje natural, por texto o por voz, **sin navegar manualmente** por los módulos. Nunca escribe sin confirmación explícita del usuario.

## Variables de entorno (solo backend — `apps/api/.env`)

| Variable | Descripción | Default en `.env.example` |
|---|---|---|
| `OPENAI_API_KEY` | Tu clave de OpenAI. **Nunca** va al frontend. Sin esta clave, el asistente funciona con el intérprete local (reglas) y la transcripción por voz responde "no configurado". | _(vacía)_ |
| `OPENAI_MODEL` | Modelo de Responses API con Function Calling. | `gpt-4o-mini` |
| `OPENAI_TRANSCRIPTION_MODEL` | Modelo de transcripción de audio. | `gpt-4o-mini-transcribe` |
| `OPENAI_MAX_TOKENS` | Máximo de tokens de salida por interpretación. | `1500` |

> Los defaults son modelos vigentes compatibles con Responses API / transcripción. Si tu cuenta tiene modelos más nuevos (ej. `gpt-6-mini`, `gpt-transcribe`), cambialos por env sin tocar código. No se pudo verificar la disponibilidad de esos identificadores sin API key.

## Endpoints agregados (todos con JWT — `AuthGuard`)

| Endpoint | Descripción |
|---|---|
| `POST /api/assistant/chat` `{ message, sessionId }` | Interpreta el mensaje. Puede abrir una operación pendiente y pedir faltantes, responder una consulta, o dejar la operación esperando confirmación. Devuelve `{ reply, state, pending }`. |
| `POST /api/assistant/confirm` `{ sessionId }` | Ejecuta la operación pendiente (una sola vez: se elimina antes de ejecutar). |
| `POST /api/assistant/cancel` `{ sessionId }` | Descarta la operación pendiente. |
| `POST /api/assistant/transcribe` (multipart `audio`, hasta 10 MB) | Transcribe con OpenAI. Sin API key responde `503` con mensaje claro. |

Estados devueltos por el chat: `idle`, `waiting_for_information`, `waiting_for_confirmation`, `success`, `error`. El front suma `recording`, `transcribing`, `thinking` y `executing` durante el proceso.

## Cómo funciona

1. **Orquestador en backend** (`apps/api/src/modules/assistant/assistant.service.ts`): mantiene por usuario+sesión una operación pendiente (`createProduct | createPatient | createSupplier | createMovement`) con los datos recopilados, el campo que está preguntando y vencimiento a 15 minutos. La lógica de faltantes, validación, resolución de referencias por nombre y confirmación vive **en el backend**, no en el modelo.
2. **OpenAI** (`openai.service.ts`): Responses API con Function Calling (`parallel_tool_calls: false`). Las herramientas son `create_product`, `create_patient`, `create_supplier`, `create_movement`, `get_stock`, `get_patients`, `get_suppliers`, `get_recent_movements`, `get_financial_summary`. El modelo solo *extrae* datos con esquemas cerrados; el backend sanitiza, valida enums/números, resuelve nombres contra la DB y nunca acepta IDs calculados por el modelo. Todas las escrituras pasan por los servicios existentes (`ProductService`, `PatientService`, `SupplierService`, `FinanceService`).
3. **Fallback local**: sin API key (o si OpenAI falla), un intérprete determinístico en español cubre las mismas intenciones y la recopilación campo por campo. No inventa valores: si falta un campo obligatorio, lo pregunta.
4. **Confirmación obligatoria**: nada se escribe sin que el usuario confirme (botón en la UI o "sí" por chat). La confirmación se valida en backend contra la operación pendiente de su sesión. Cancelar borra la operación.
5. **Voz**: el front usa `MediaRecorder` (grabación con timer, máx. 60 s), envía el archivo al backend y este lo transcribe con OpenAI. La transcripción se muestra como mensaje del usuario y se interpreta igual que un texto. No se usa Realtime API ni se almacenan audios.
6. **Permisos**: mismos JWT que el resto de la API. Hoy el guard valida autenticación (los roles no son granulares por endpoint en la API actual); el asistente no amplía permisos.

## Campos obligatorios reales (según los modelos actuales)

- **Producto**: `name`, `stock` (gramos, inicial), `pricePerGram` (venta ARS). *(Los ejemplos del spec con "precio de compra"/"unidades" no existen en el modelo: no se inventaron campos.)*
- **Paciente**: `name`. La fecha de ingreso se guarda sola.
- **Proveedor**: `name` (contacto y notas opcionales; no se preguntan si no surgieron).
- **Movimiento**: `type` (income/expense; si no se especifica, es **income**) y `amount` (se deriva de gramos × precio si hay producto+gramos); `description` obligatoria en egresos; `paymentMethod` default `cash` si no se dice; producto/paciente opcionales (se resuelven por nombre contra la DB; si no existen o hay ambigüedad, se pregunta).

### Regla fija: dispensar / vender / entregar

Si el usuario dice **dispensar, vender, entregar o dar** un producto, el asistente asume que debe cargar un **movimiento de ingreso** y aplica las herramientas `search_patients` / `search_products` para seleccionar paciente y producto **existentes** (las coincidencias parciales se confirman con el usuario antes de aceptarse; las exactas se toman tal cual). Para dispensar son obligatorios: producto, paciente, gramos y medio de pago (efectivo o transferencia — se pregunta si falta). El monto se calcula siempre como `gramos × precio por gramo` del producto en la base de datos. Los egresos solo se cargan cuando el usuario los especifica.

## Testing

- **Real (sin OpenAI, fallback local)**: flujo conversacional completo verificado por API — creación de producto campo por campo con confirmación, paciente en una frase, proveedor, movimiento sin tipo (pregunta antes de ejecutar), consultas (pacientes, últimos movimientos), cancelación, doble confirmación sin duplicar, y transcripción sin key → 503 claro. Bug detectado y corregido en la prueba: *"por una donación"* no debe pisar el monto.
- **Pendiente (requiere tu `OPENAI_API_KEY`)**: Function Calling real de Responses API y transcripción real con `gpt-transcribe`/`gpt-4o-mini-transcribe`. Al cargar la key en `apps/api/.env` y reiniciar la API (`pnpm --filter @ktn/api start`), se prueban esos dos caminos; el resto ya está cubierto por el fallback.
