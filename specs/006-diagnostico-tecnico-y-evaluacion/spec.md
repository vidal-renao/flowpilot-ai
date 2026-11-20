# Spec 006 · Diagnóstico técnico distinguible y evaluación de calidad (propuesta)

- **Estado:** PROPUESTA. Conciliación hecha (T01); pendiente QA de especificación (T02) y aprobación de Vidal. Nada de lo descrito aquí está implementado.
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

### Decisiones que necesitan a Vidal antes de tocar código
1. **Dónde persistir el diagnóstico**: ¿columna nueva en `documents` (migración aditiva, sin tocar otros schemas, cumple constitución §3.3) o ampliar `ai_calls` para que `error_code` distinga esto sin tocar `documents`? Los datos de IA (REQ-B3-10) ya guardan `status` y `error_code`; podría bastar con no descartar esa fila y añadir una consulta, sin migración nueva.
2. **Qué códigos de extracción son «recuperables»**: un `pdfjs-dist` fallando transitoriamente sí; un PDF corrupto permanentemente no debería agotar reintentos infinitos — hay que fijar la lista antes de tocar el protocolo de intentos de ADR-0008.
3. **Si esto merece un ADR propio** o basta con esta spec: la constitución exige ADR solo si cambia una decisión de arquitectura; aquí no cambia nada de lo ya decidido, así que de entrada no parece necesario — a confirmar.
4. **Prioridad frente a B10**: ¿esto se hace antes de la demo de Upwork (para que la demo pueda enseñar el caso de fallo técnico con honestidad) o se deja para después?

## 4. Fuera de esta fase (igual que proponía ChatGPT, confirmado)
OCR y fotografías, VPS/k3s/Helm, nuevas integraciones ERP/CRM, cambio de proveedor de IA, publicación o despliegue de demo, ampliar a presupuestos/pedidos.

## 5. Siguiente paso
Presentar esta conciliación a Vidal (hecho, ver chat) con las 4 decisiones del §3. No se escribe ningún test ni código hasta que las resuelva — igual que exige la constitución §1.1 y el propio documento de ChatGPT en su T02/T03.

---
© 2026 VIDAL ECOSYSTEM.
