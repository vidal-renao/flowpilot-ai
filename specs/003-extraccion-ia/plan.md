# Plan · Spec 003 · B3 · Extracción con IA

Estado: **Proposed**. Agente: `architect`. Fecha: 2026-11-06. Asume las recomendaciones D1–D6 de `spec.md`.

## Flujo de `extract`
1. Autenticar y validar como hoy (T4, T5).
2. Comprobar intento vigente y consentimiento (REQ-B3-08).
3. Descargar el PDF de Storage con `service_role`.
4. `provider.extractInvoice(pdf, { locale })`.
5. Validar con `invoiceExtraction` (Zod).
6. `save_extraction` en una transacción, o aviso `extract_failed` si falla.
7. Registrar la llamada en `ai_calls`.

## Código
| Archivo | Contenido |
|---|---|
| `lib/ai/types.ts` | `AiProvider`, `ExtractionResult`, métricas de uso |
| `lib/ai/schema.ts` | `invoiceExtraction` y versión de esquema |
| `lib/ai/providers/simulated.ts` | Factura ficticia determinista, derivada del SHA-256 del PDF |
| `lib/ai/index.ts` | Selección del proveedor desde el entorno |
| `lib/server/extraction.ts` | Pasos 2 a 7 |
| `app/api/steps/extract/route.ts` | Llama a `lib/server/extraction.ts` |

## Base de datos (migración 0008, `ai_extraction`)
- `ai_calls`: espacio, ejecución, intento, proveedor, modelo, tokens de entrada y salida, coste en USD, duración, estado (`ok`, `invalid_output`, `provider_error`, `blocked_no_consent`) y código de error.
- `save_extraction(p_execution, p_attempt, p_kind, p_extracted, p_confidence)`: registra `extract` y guarda el borrador si el intento es vigente.
- RLS forzada; `ai_calls` solo la lee el propietario. Retención de 12 meses según ADR-0005.

## Variables
| Variable | Valor en dev | Notas |
|---|---|---|
| `AI_PROVIDER` | `simulated` | Sustituye a `AI_DEFAULT_PROVIDER`, que nunca se ha usado |
| `AI_MIN_CONFIDENCE` | `0.8` | |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | Vacías | Solo cuando haya proveedores reales |

## Validación
| Nivel | Qué cubre |
|---|---|
| Unidad | Esquema, simulado determinista, selección de proveedor, datos mínimos |
| Contrato | El mismo conjunto de PDFs ficticios pasa por cualquier proveedor |
| RLS | `ai_calls` y `save_extraction` |
| Rutas | `extract` con salida válida, inválida, sin consentimiento e intento antiguo |
| Aceptación | En el PC de Vidal: un PDF llega a `revision` con campos simulados |

## Migración y despliegue
- La 0008 se aplica en Zúrich solo con OK expreso.
- Sin despliegue y sin gasto.

---
© 2026 VIDAL ECOSYSTEM.
