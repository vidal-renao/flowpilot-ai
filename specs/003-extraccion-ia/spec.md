# Spec 003 · B3 · Extracción con IA (proveedor simulado)

- **Estado:** Aprobada por Vidal el 2026-11-06, con las recomendaciones D1–D6 (ADR-0009). Sin implementar.
- **Agente:** `architect`. **Fecha:** 2026-11-06.
- **Viene de:** Spec 001, bloque B3. ADR-0003, ADR-0008, constitución §2, §4 y §5.
- **Restricción de Vidal (2026-11-06):** sin claves de pago. B3 se construye y prueba con un proveedor simulado; OpenAI y Claude reales quedan para cuando él lo decida.

## Objetivo
`/api/steps/extract` deja de ser esqueleto: obtiene campos de factura, los valida con un esquema Zod común y los guarda como borrador con su confianza. Todo sigue terminando en `revision`. Cada llamada a la IA queda en `ai_calls`, sin texto del documento.

## Alcance
| Entra | No entra |
|---|---|
| Interfaz `AiProvider` y proveedor `simulated` | Proveedores reales `openai` y `anthropic` (D1) |
| Esquema Zod de factura suiza con confianza por campo | Reglas deterministas de IVA, IBAN y duplicados (B4) |
| Migración 0008: `ai_calls` y `save_extraction` | Bandeja de revisión y edición de campos (B5) |
| Bloqueo sin consentimiento nDSG | Elegir proveedor por espacio (D6) |
| PDFs de muestra ficticios en `tests/contract/` | Presupuestos y pedidos: solo facturas en B3 |

## Campos de factura
Cada campo lleva `value` (o null) y `confidence` entre 0 y 1.

| Campo | Tipo |
|---|---|
| `supplier_name` | Texto, máx. 200 |
| `supplier_vat_id` | Texto, formato `CHE-123.456.789` con sufijo opcional `MWST`/`TVA`/`IVA` |
| `invoice_number` | Texto, máx. 64 |
| `invoice_date`, `due_date` | Fecha ISO |
| `currency` | `CHF` o `EUR` |
| `net_amount`, `vat_amount`, `total_amount` | Número con 2 decimales, ≥ 0 |
| `vat_rate` | 8.1, 2.6, 3.8 o 0 |
| `iban` | Texto sin espacios, máx. 34 |
| `lines` | Hasta 50 líneas: descripción, cantidad, importe |

`documents.extracted` guarda además `provider`, `model` y `schema_version`. `documents.confidence` es la mínima de los campos obligatorios: proveedor, número, fecha, total y moneda.

## Requisitos

### Adaptador
**REQ-B3-01.** THE código SHALL llamar a la IA solo a través de `AiProvider.extractInvoice(pdf, context)`, que devuelve datos sin validar y métricas de uso.
- CA: ninguna ruta importa un SDK de IA directamente (test de importaciones).

**REQ-B3-02.** WHERE `AI_PROVIDER=simulated`, THE proveedor SHALL devolver una factura ficticia determinista para el mismo PDF, sin red, con coste 0.
- CA: el mismo PDF da el mismo resultado; ninguna llamada a `fetch` durante el test.
- CA: los datos llevan `provider: "simulated"` y no se confunden con una extracción real.

**REQ-B3-03.** IF `AI_PROVIDER` vale `openai` o `anthropic` sin proveedor implementado o sin su clave, THEN THE app SHALL negarse a arrancar con un error que nombre la variable, nunca su valor.

### Extracción
**REQ-B3-04.** WHEN llega `extract` con ejecución e intento vigentes, THE API SHALL leer el PDF desde Storage, llamar al proveedor y validar la salida con el esquema Zod.
- CA: el PDF solo se lee en el servidor; n8n sigue recibiendo solo ids.

**REQ-B3-05.** IF la salida no cumple el esquema, THEN THE API SHALL no guardar nada en `documents`, registrar la llamada como `invalid_output` y avisar del fallo con `extract_failed`.
- CA: un test con salida inválida deja `extracted` en null y el intento se reintenta según ADR-0008.

**REQ-B3-06.** WHEN la salida es válida, THE API SHALL guardar `extracted`, `confidence` y `kind = factura` en una transacción con el paso `extract`, y SHALL dejar el resto del flujo igual: todo a `revision`.
- CA: repetir el paso no duplica ni sobrescribe con un intento antiguo.

**REQ-B3-07.** THE API SHALL tratar un campo con `confidence` < `AI_MIN_CONFIDENCE` (0,8) como dudoso, guardándolo con su confianza sin descartarlo.
- CA: B5 podrá resaltarlo; B3 no cambia el destino, que ya es revisión.

### nDSG y datos mínimos
**REQ-B3-08.** IF el espacio no tiene `ai_external_consent_at` y el proveedor no es `simulated`, THEN THE API SHALL no enviar nada, registrar la llamada como `blocked_no_consent` y llevar el documento a `revision` sin datos.
- CA: test con consentimiento retirado; ninguna llamada al proveedor.

**REQ-B3-09.** THE proveedor SHALL recibir solo el PDF de ese documento y el idioma del espacio; nunca otros documentos, nombres de usuarios ni historial.
- CA: test del contexto enviado.

**REQ-B3-10.** THE `ai_calls` y los logs SHALL contener solo ids, proveedor, modelo, tokens, coste, duración, estado y código de error.
- CA: test de columnas y de claves de log.

### Base de datos
**REQ-B3-11.** THE migración 0008 SHALL crear `ai_calls` con RLS forzada (lee el propietario del espacio) y `save_extraction` solo para `service_role`, tocando solo `flowpilot`.
- CA: tests RLS de permitir y denegar.

## Decisiones de Vidal
Aprobada la columna «Decisión» el 2026-11-06. Las alternativas quedan descartadas.

| # | Pregunta | Decisión | Alternativa descartada |
|---|---|---|---|
| D1 | ¿Escribimos ya los proveedores reales? | **No.** Solo `simulated`; los reales en una tarea aparte cuando des el OK al gasto | Escribirlos sin probar: código que nadie ha ejecutado |
| D2 | ¿Qué se enviará a la IA real? | **El PDF completo**, solo ese documento. Las facturas escaneadas no tienen texto | Extraer el texto en el servidor: más barato, pero falla con escaneos |
| D3 | ¿Qué pasa sin consentimiento? | **A revisión sin datos**, con la llamada registrada como bloqueada | Marcar la ejecución como fallida: confunde un ajuste con un error |
| D4 | ¿Umbral de confianza? | **0,8** configurable con `AI_MIN_CONFIDENCE` | Sin umbral hasta B5 |
| D5 | ¿Qué documentos? | **Solo facturas** en B3; el resto queda `desconocido` | Presupuestos y pedidos ya: triplica esquemas y tests |
| D6 | ¿Proveedor por espacio? | **Global por variable** en fase 1 | Columna `workspaces.ai_provider` ya, como dice ADR-0003 |

### Diferencias detectadas
| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Proveedor por espacio | ADR-0003: columna `workspaces.ai_provider`, que no existe | Esta spec: global por variable | D6 |
| Proveedor por defecto | ADR-0003: `openai` | Restricción de Vidal: sin claves; en desarrollo `simulated` | D1. ADR-0003 sigue vigente para producción |

## Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | El simulado no demuestra la calidad de extracción ante Upwork | Aceptado por la restricción | La demo lo dirá; la prueba real llega con el OK de gasto |
| R2 | El esquema puede no encajar con la salida real de OpenAI o Claude | Unknown | Tests de contrato iguales para todos los proveedores; se ajusta al añadirlos |
| R3 | PDFs grandes y límite de 4,5 MB de Vercel | Pending (ya anotado) | Antes del primer despliegue |

---
© 2026 VIDAL ECOSYSTEM.
