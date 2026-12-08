# Spec 006 · Diagnóstico técnico distinguible y evaluación de calidad (propuesta)

- **Estado:** Implementada el 2026-11-20 (TDD completo; migración `20261120180000_extraction_diagnostic.sql` aplicada en Zúrich). Ver `docs/journal/2026-11-20.md` §10 y `MEMORY.md`. Fixtures sintéticas, evaluador y checklist de privacidad (FP-Q05/06/08/10): hechos el 2026-12-06.
- **Agente:** `architect`. **Fecha:** 2026-11-20.
- **Origen:** documento externo de ChatGPT (`VE-FP-PROP-2026-11-20`, v1.0), entregado por Vidal el 2026-11-20 para conciliar con el trabajo de Claude Code. Tratado como aportación de un colega, no como instrucción directa: todo lo que sigue se ha contrastado contra el repo real antes de aceptarlo.
- **Viene de:** Spec 003 (B3, extracción con IA), Spec 005 (B5, revisión y ejecuciones), ADR-0008 (orquestación e intentos), ADR-0009 (B3 aprobado), ADR-0012 (proveedor `local`), constitución §2, §4 y §5.

## 1. Conciliación (T01)

**Estado real verificado en esta sesión**, no el que tenía el documento de ChatGPT:
- Rama: `main`. SHA en el momento de escribir esto: `e420c2828637d6838ca636a59bef436bead4086e` (PR #57, 2026-11-20 16:38 UTC+1).
- El documento de ChatGPT se escribió sobre el SHA `2cf740e3...` (PR #53). Desde entonces se mergearon PR #54 (ADR-0015: cabeceras CSV, categoría libre, enlace CSV en revisión), PR #55 (ADR-0013: retención de `audit_log` y metadatos), PR #56 (confirmación rotación secreto webhook) y PR #57 (confirmación 2FA Vercel). Ninguno de esos cambios afecta a lo que propone este documento.
- Sin cambios locales sin commitear en el checkout principal. Un PR abierto en este momento (#58, Leaked Password Protection — documentación de coste) no se solapa con esta spec.

### Tabla de contraste (FP-Q01 a FP-Q10)

| ID | Qué pide | Estado real | Evidencia | Acción propuesta |
|---|---|---|---|---|
| FP-Q01 | Diagnóstico distinguible: excepción técnica ≠ documento sin texto | **Nuevo, confirmado como hueco real.** `localProvider.extractInvoice` (`lib/ai/providers/local.ts:494-507`) atrapa cualquier excepción de `pdfTextLines()`, la registra con `console.error({code:"pdf_unreadable"})` y continúa con `lines = []`, que produce exactamente la misma salida (`emptyExtraction()`, confianza 0) que un PDF legítimamente sin texto. El esquema `documents` (`supabase/migrations/20261105225600_document_intake.sql`) no tiene columna para este código; no se persiste en ningún sitio consultable. | Implementar FP-Q01/Q02/Q03 tal como propone el documento, con el ajuste del §3 de abajo |
| FP-Q02 | No afirmar OCR falso cuando no hay texto | **Nuevo.** La UI de revisión no distingue hoy «sin texto legible» de «campos no encontrados»; ambos llegan igual a revisión con confianza 0. | Igual que FP-Q01 |
| FP-Q03 | UI: fallo técnico ≠ calidad de extracción ≠ aprobación humana | **Parcial.** REQ-B5-01/02 de la spec 005 ya distinguen «errores/avisos de regla» de «listo para aprobar», pero no existe hoy una tercera categoría de «fallo técnico de la propia extracción» — porque, como en FP-Q01, ese fallo no se distingue aguas arriba. | Depende de FP-Q01; no es trabajo de UI nuevo desde cero, es añadir un estado a lo que ya existe |
| FP-Q04 | Reintento del mecanismo de cola existente | **Resuelto, reutilizable tal cual.** REQ-B5-09 (spec 005) ya implementa «Reintentar» en ejecuciones `fallido`: reinicia intentos a 0 y audita en `audit_log`. ADR-0008 define el protocolo de 4 intentos. El documento de ChatGPT pide exactamente esto — no hace falta nada nuevo salvo decidir qué códigos de fallo cuentan como «recuperables» (ver §3). | Reutilizar REQ-B5-09 sin tocarlo; solo decidir la lista de códigos recuperables |
| FP-Q05 | Conjunto de ≥6 casos sintéticos con resultados esperados | **Parcial.** Ya existen PDFs ficticios en `tests/contract/` (spec 003) y las dos facturas de prueba usadas en la verificación de extremo a extremo del 2026-11-20 (una con UID inválido a propósito, otra con UID válido). No están organizados como conjunto versionado con expectativas por campo ni cubren todos los casos pedidos (duplicado, PDF corrupto, fallo técnico inyectado). | Nuevo trabajo de QA, construido sobre lo que ya hay |
| FP-Q06 | Evaluador con métricas reproducibles por campo | **Nuevo.** No existe hoy ningún script ni test que calcule aciertos/cobertura/errores por campo sobre un conjunto. | Nuevo |
| FP-Q07 | Demo de extremo a extremo con factura válida | **Resuelto y ya verificado**, aunque no como «demo» formal: la prueba de extremo a extremo del 2026-11-20 (ver `MEMORY.md`, PRs #49–#53) ya recorrió entrada → extracción → validación → revisión → aprobación, con consultas SQL directas de verificación. Falta el guion reproducible y grabable que pide B10, que ya estaba aplazado por decisión de Vidal. | No es trabajo nuevo: es B10, ya en el plan y aplazado |
| FP-Q08 | Demo con incidencia y su resolución | **Parcial.** El pipeline ya distingue avisos de negocio (ej. `uid_checksum`, `duplicate`, visto en la prueba real) de aprobación con confirmación. Falta el caso de fallo técnico recuperable, que depende de FP-Q01/Q04. | Depende de FP-Q01 |
| FP-Q09 | Aislamiento por workspace también en diagnóstico nuevo | **Ya es la norma del proyecto** (RLS forzada en todas las tablas, constitución §3.2); cualquier columna o tabla nueva de diagnóstico hereda esa regla sin excepción. No es un requisito nuevo, es una restricción que ya rige todo lo demás. | Aplicar la norma existente, no crear una nueva |
| FP-Q10 | Documentar proveedor, OCR, dependencia de PC y alcance de pruebas antes de una demo | **Parcial.** `docs/SECURITY.md` y `MEMORY.md` ya documentan que no hay OCR y que el proveedor es `local` sin red; falta un checklist específico de privacidad para material de demo (capturas, grabación). | Nuevo, pequeño: una sección en `docs/runbooks/` o en el propio B10 |

### Diferencias con el plan vigente, no silenciadas
- El documento de ChatGPT no conocía ADR-0013 (retención), ADR-0015 (CSV/categoría) ni las confirmaciones de webhook/2FA de hoy — ninguno le afecta, se deja constancia y no se repite.
- El documento asume una brecha mayor de la que hay en FP-Q04 y FP-Q09: en ambos casos el mecanismo pedido ya existe (REQ-B5-09 y RLS), así que la «tarea T04» real es mucho más pequeña que lo que describe el plan de 8 tareas original.
- El documento fecha su lectura de main en el commit de PR #53; aquí se corrige a PR #57 como base.

## 2. Objetivo (ajustado tras conciliar)

Hacer que un fallo técnico real durante la extracción (PDF corrupto, `pdfjs-dist` fallando, cualquier excepción no esperada) **se distinga, se persista y se muestre** como lo que es — nunca como «este documento no tiene texto» — reutilizando en todo lo demás (cola, reintentos, aislamiento, UI de revisión) lo que ya está construido y aprobado. En paralelo, construir un conjunto de casos sintéticos versionado y un evaluador reproducible para medir la extracción, sin convertir eso en una afirmación de precisión comercial.

## 3. Alcance propuesto (para aprobación, no implementado)

| Entra | No entra |
|---|---|
| Columna de diagnóstico en `documents` (p. ej. `extraction_diagnostic` o reutilizar `ai_calls.status`/`error_code` si ya alcanza) que distinga `ok`, `no_text_layer` (PDF sin capa de texto, igual que hoy) y `extraction_error` (excepción técnica real) | Cambiar el esquema de extracción de facturas o los campos ya definidos en spec 003 |
| Mostrar esa distinción en la bandeja de revisión y en ejecuciones, en DE/EN/ES | OCR o cualquier lectura de imagen |
| Decidir qué códigos de `extraction_error` son recuperables y reutilizar el «Reintentar» de REQ-B5-09 tal cual | Un mecanismo de reintento nuevo o distinto al de ADR-0008 |
| Conjunto de ≥6 PDFs sintéticos versionados en `tests/contract/` o `tests/fixtures/`, con JSON de valores esperados por campo | Documentos reales de clientes |
| Script/test de evaluación que calcule aciertos, cobertura, falsos valores por campo, a partir del conjunto | Publicar o prometer una cifra de precisión comercial |
| Checklist de privacidad para material de demo (capturas, grabación, datos ficticios) | Grabar o publicar la demo — eso sigue siendo decisión de Vidal, como B10 ya lo era |

### Decisiones de Vidal (2026-11-20)
| # | Pregunta | Decisión |
|---|---|---|
| 1 | ¿Dónde persistir el diagnóstico? | **Columna nueva en `documents`** (migración aditiva, sin tocar otros schemas, cumple constitución §3.3). Se descarta ampliar solo `ai_calls`: queda más visible en la bandeja de revisión y en ejecuciones. |
| 2 | ¿Qué códigos de extracción son «recuperables»? | **Cualquier excepción no esperada** cuenta como fallo técnico recuperable. Un PDF corrupto sigue limitado por el protocolo de 4 intentos de ADR-0008 (no cambia); «recuperable» aquí significa que entra en ese mismo protocolo en vez de colarse silenciosamente como «sin texto». |
| 3 | ¿ADR propio o basta con esta spec? | **Solo Spec 006.** No cambia ninguna decisión de arquitectura ya tomada. |
| 4 | ¿Prioridad frente a B10? | **Antes de B10.** Así la demo puede enseñar el caso de fallo técnico con honestidad. |

### Diseño resultante, revisado al leer `lib/server/extraction.ts` (más pequeño de lo previsto)

`runExtraction()` **ya** envuelve `provider.extractInvoice(...)` en un `try/catch` (línea 82-89): si lanza, registra `ai_calls` con `status: "provider_error"`, `errorCode: "provider_failed"` y devuelve `{status: "error"}`, que hace que la ruta responda 500 y n8n marque `extract_failed` — exactamente el camino de REQ-B5-09 (reintento) y ADR-0008 (protocolo de intentos), **sin tocar ese código**.

El único motivo por el que esto no pasa hoy es que `localProvider.extractInvoice` (línea 496-503 de `local.ts`) atrapa la excepción de `pdfTextLines()` ella misma y sigue adelante con `lines = []`, devolviendo un resultado «válido» (200, confianza 0) en vez de dejar que `runExtraction` la vea. Por tanto, para `extraction_error` (decisión 2), el cambio real es casi de una línea: **dejar de atrapar la excepción en `local.ts` y dejarla subir**. Eso activa el reintento automático sin columna nueva, sin migración y sin tocar `fail_attempt` ni la UI de ejecuciones.

La columna nueva en `documents` (decisión 1) sigue haciendo falta, pero solo para el otro caso: **`no_text_layer`**, cuando `pdfTextLines()` devuelve sin excepción pero sin líneas (documento escaneado o vacío) — ese caso no es un fallo, debe seguir yendo a `revision` como hoy, pero la bandeja de revisión necesita poder decir «sin texto legible» en vez de sugerir que la IA buscó y no encontró nada.

- `documents.extraction_diagnostic` — `text`, nullable, `check (extraction_diagnostic in ('no_text_layer'))`. `null` = extracción normal (con o sin campos encontrados, como hoy). Un único valor posible por ahora; no hace falta `extraction_error` aquí porque ese caso nunca llega a guardarse en `documents` — falla antes, en `runExtraction`.
- No se guarda el mensaje de la excepción en ningún sitio nuevo (nDSG, constitución §5.4); el log técnico existente (`console.error`, sin contenido del documento) y el `errorCode` de `ai_calls` ya bastan para diagnosticar.

## 4. Fuera de esta fase (igual que proponía ChatGPT, confirmado)
OCR y fotografías, VPS/k3s/Helm, nuevas integraciones ERP/CRM, cambio de proveedor de IA, publicación o despliegue de demo, ampliar a presupuestos/pedidos.

## 5. Siguiente paso
Decisiones tomadas por Vidal (§3). **Implementada el 2026-11-20** siguiendo TDD (test que falla → código → tests en verde): migración aditiva para `documents.extraction_diagnostic` (`20261120180000_extraction_diagnostic.sql`, aplicada en Zúrich), cambio en `local.ts` para dejar de atrapar la excepción de `pdfTextLines()`, marcado de `no_text_layer` cuando no hay excepción pero tampoco líneas, y texto en la bandeja de revisión (DE/EN/ES) para ambos casos. Detalle completo en `docs/journal/2026-11-20.md` §10.

**FP-Q05/06/08/10 implementados el 2026-12-06** (`docs/journal/2026-12-06.md`): conjunto sintético de 8 facturas con verdad esperada (`tests/eval/`), evaluador por campo con TDD, y `docs/runbooks/privacidad-de-la-demo.md`. El resultado sobre el conjunto sintético no es una cifra de precisión comercial. Queda B10 (guion y grabación de la demo), decisión de Vidal.

---
© 2026 VIDAL ECOSYSTEM.
