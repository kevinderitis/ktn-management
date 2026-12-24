# Modelo de datos - KTN Management (MongoDB)

## Convenciones

- Base: MongoDB + Mongoose.
- Timestamps: `createdAt`, `updatedAt` en todas las colecciones.
- Borrado: **soft-delete** solo donde aplique (`isDeleted`/`status`); registros críticos nunca se eliminan físicamente.
- Dinero: `Decimal128` (o string decimal normalizada) + `currency` (ISO 4217, default `ARS`). Cálculos en backend con librería decimal.
- Cantidades: decimal soportado; unidad definida por producto/lote.
- Zona horaria operativa: `America/Argentina/Buenos_Aires` (fechas se guardan en UTC).

## Colecciones

### users
- `email` (string, unique, lowercase)
- `passwordHash` (string)
- `firstName`, `lastName`
- `roleIds` (ObjectId[] -> roles)
- `status` (`ACTIVE` | `INACTIVE`)
- `lastLoginAt` (date)
- `refreshTokenHash` (string | null) / sesiones en colección separada si se requiere multi-sesión
- `pwaPinHash` (string | null) *(también puede vivir en pwa_configurations por usuario)*
- `pwaPinEnabled` (boolean)
- `failedPinAttempts` (number)
- `pinLockedUntil` (date | null)
- Índices: `email` unique, `status`.

### roles
- `code` (`ADMIN` | `ADMINISTRATION` | `INVENTORY_MANAGER` | `OPERATOR` | `VIEWER`) unique
- `name`
- `permissions` (string[]) (ej. `inventory:read`, `finance:write`)
- Índices: `code` unique.

### patients
- `alias` (string, unique, requerido) — identificador principal de búsqueda
- `firstName`, `lastName` (opcionales según necesidad administrativa)
- `contactInformation` (obj: phone/email/address; mínimo necesario)
- `status` (`ACTIVE` | `INACTIVE`)
- `registrationDate` (date)
- `authorizationInformation` (obj: type, number, issuer, validFrom, validUntil, status)
- `documentationReferences` (ObjectId[] -> documents)
- `administrativeNotes` (string)
- `createdBy` (ObjectId -> users)
- Índices: `alias` unique, `status`, `authorizationInformation.validUntil`.

### products
- `name`
- `code` (unique)
- `category` (string)
- `description`
- `measurementUnit` (`GRAMS` | `MILLILITERS` | `UNITS`)
- `minimumStock` (decimal)
- `active` (boolean)
- Índices: `code` unique, `name`, `category`, `active`.

### product_batches
- `productId` (ObjectId -> products)
- `batchCode` (string)
- `initialQuantity` (decimal)
- `currentQuantity` (decimal, derivable/denormalizado para performance; fuente = ledger)
- `unit` (mismo que producto)
- `expirationDate` (date | null)
- `documentationReferences` (ObjectId[] -> documents)
- `status` (`ACTIVE` | `CLOSED` | `REVIEW`)
- Índices: `productId`, `batchCode` (unique por producto), `expirationDate`, `status`.

### inventory_movements (ledger inmutable)
- `productId` (ObjectId -> products)
- `batchId` (ObjectId -> product_batches, nullable para ajustes globales si aplica)
- `quantity` (decimal, siempre positiva; el signo lo define `movementType`)
- `movementType` (`INITIAL_STOCK` | `AUTHORIZED_INBOUND` | `AUTHORIZED_OUTBOUND` | `ADJUSTMENT_IN` | `ADJUSTMENT_OUT` | `REVERSAL`)
- `date` (date)
- `responsibleUserId` (ObjectId -> users)
- `referenceId` (ObjectId polymorphic: authorized_operation / adjustment / original movement)
- `referenceType` (`AUTHORIZED_OPERATION` | `MANUAL` | `REVERSAL` | `SYSTEM`)
- `reason` (string, requerido para ajustes/reversiones)
- `description` (string)
- `reversesMovementId` (ObjectId -> inventory_movements | null)
- `createdAt` (inmutable)
- Índices: `productId + date`, `batchId + date`, `referenceId`, `movementType`, `reversesMovementId`.
- **Regla:** no se permite update/delete; correcciones via `REVERSAL` + nuevo movimiento.

### authorized_operations
- `code` (unique, legible)
- `patientId` (ObjectId -> patients)
- `productId` (ObjectId -> products)
- `batchId` (ObjectId -> product_batches)
- `quantity` (decimal)
- `date` (date)
- `responsibleUserId` (ObjectId -> users)
- `authorizationReference` (string/obj; referencia a autorización vigente)
- `status` (`PENDING` | `CONFIRMED` | `CANCELLED` | `REVERSED`)
- `notes` (string)
- `inventoryMovementId` (ObjectId -> inventory_movements | null)
- Índices: `code` unique, `patientId + date`, `productId + date`, `status`, `date`.
- **Regla:** confirmar crea movimiento `AUTHORIZED_OUTBOUND` en la misma transacción.

### incomes
- `description`
- `category` (string; catálogo configurable)
- `amount` (Decimal128)
- `currency` (`ARS` default)
- `paymentMethod` (`CASH` | `BANK_TRANSFER` | `CRYPTO` | `OTHER`)
- `date` (date)
- `responsibleUserId` (ObjectId -> users)
- `supportingDocumentId` (ObjectId -> documents | null)
- `notes`
- `status` (`CONFIRMED` | `VOIDED`) (void crea registro de auditoría, no delete)
- Índices: `date`, `category`, `paymentMethod`, `status`.

### expenses
- `description`
- `category`
- `amount` (Decimal128)
- `currency` (`ARS` default)
- `paymentMethod` (`CASH` | `BANK_TRANSFER` | `CRYPTO` | `OTHER`)
- `date`
- `supplierId` (ObjectId -> suppliers | null)
- `responsibleUserId` (ObjectId -> users)
- `supportingDocumentId` (ObjectId -> documents | null)
- `notes`
- `status` (`CONFIRMED` | `VOIDED`)
- Índices: `date`, `category`, `supplierId`, `paymentMethod`, `status`.

### suppliers
- `name`
- `contact` (name, phone, email, address)
- `documentationReferences` (ObjectId[] -> documents)
- `notes`
- `active` (boolean)
- Índices: `name`, `active`.

### audit_logs (inmutable)
- `actorUserId` (ObjectId -> users | null)
- `action` (string, ej. `PATIENT_CREATE`, `INVENTORY_REVERSAL`, `PIN_FAILED`)
- `entityType` (string)
- `entityId` (ObjectId/string)
- `before` (obj, snapshot parcial)
- `after` (obj)
- `metadata` (ip, userAgent, source=`WEB|PWA|AI`)
- `createdAt`
- Índices: `entityType + entityId`, `actorUserId + createdAt`, `action + createdAt`.

### ai_interactions
- `userId` (ObjectId -> users)
- `channel` (`WEB` | `PWA`)
- `inputType` (`TEXT` | `VOICE`)
- `transcript` (string)
- `userMessage`
- `assistantMessage`
- `toolCalls` (array: name, args, resultStatus)
- `requiresConfirmation` (boolean)
- `confirmedAt` (date | null)
- `status` (`COMPLETED` | `PENDING_CONFIRMATION` | `FAILED`)
- `createdAt`
- Índices: `userId + createdAt`, `status`.

### documents
- `filename`, `mimeType`, `size`
- `storageKey` (ruta privada)
- `bucket/provider`
- `entityType`, `entityId`
- `uploadedBy` (ObjectId -> users)
- `checksum`
- Índices: `entityType + entityId`, `uploadedBy`.

### pwa_configurations
- `ownerUserId` (ObjectId -> users, unique) o configuración global por organización
- `pinEnabled` (boolean)
- `pinHash` (string | null, Argon2id)
- `inactivityTimeoutMinutes` (number)
- `failedAttempts` (number)
- `lockedUntil` (date | null)
- `activeSessions` (array/colección separada `pwa_sessions` recomendada)
- Índices: `ownerUserId` unique.

### pwa_sessions (recomendado)
- `userId`
- `deviceId` / fingerprint hash
- `refreshTokenHash`
- `revokedAt`
- `lastSeenAt`
- `ip`, `userAgent`

## Reglas de integridad

- Stock actual = suma de movimientos (IN/INITIAL - OUT) considerando reversiones; se puede cachear en lote/producto pero la fuente es el ledger.
- Operación autorizada confirmada => movimiento de inventario en transacción.
- Reversión nunca borra: crea movimiento `REVERSAL` vinculado.
- Validar autorización vigente del paciente antes de confirmar operación.
- Reportes financieros usan solo `incomes`/`expenses` confirmados.
- Índices compuestos para consultas del dashboard por rango de fecha.
