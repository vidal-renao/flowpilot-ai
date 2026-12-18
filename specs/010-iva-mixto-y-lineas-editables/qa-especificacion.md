# QA de especificación · Spec 010 · IVA mixto y líneas editables

- **Revisor:** agente independiente (`qa` + `security`). No redactó la spec.
- **Fecha:** 2026-12-18. **Rama:** `docs/fase-a-specs-010-013`. Solo lectura: no se ejecutó ningún test ni se tocó código.
- **Leído:** constitución, `AGENTS.md`, `MEMORY.md`, specs 004 y 005, ADR 0010, 0011, 0013, 0014, 0015, migraciones `20261208120000_motivo_aprobacion.sql` y `20261030001629_invitations_audit.sql`, y el código que la spec cita.
- **Etiquetas:** **Verified** = comprobado leyendo el código. **Unknown** = no comprobado.

## Veredicto: **Apto con cambios**

El diseño es sensato (campo aditivo, sin IA, sin migración aparente, auditoría solo de nombres). Pero hay **3 hallazgos Bloqueantes** (contradicciones internas que producirían regresiones en documentos v1 o un test imposible) y varios Mayores. Con los cambios sugeridos pasa a Apto. No debe pasar al plan sin cerrar B1–B3.

## 1. Verificación de citas `archivo:línea`

| Hecho | Resultado | Nota |
|---|---|---|
| H1 `schema.ts:5,30,32` | **Verified** | `SCHEMA_VERSION=1` en :5, `vat_rate` en :30, `vat_amount` en :31 (no :32; :32 es `total_amount`). Desfase de 1 línea: **Menor**. |
| H2 `schema.ts:10-19, 34` | **Verified** | `money` es `nonnegative` (:10-14); `line` en :16-20; `lines` max 50 en :34. |
| H3 `rules.ts:43-44`, `amounts.ts:4,8-17` | **Verified (parcial)** | `amounts.ts` tiene 15 líneas: `:8-17` no existe, es `:8-15`. Menor. |
| H4 `rules.ts:42`, `extraction.ts:106-108`, `corrections.ts:63-67` | **Verified** | El `schema_mismatch` está en `extraction.ts:106-108`; `invalid_fields` en `corrections.ts:63-74`. |
| H5 `validation/schema.ts:19,45` | **Verified** | `VALIDATION_SCHEMA_VERSION` :19, `.length(RULE_CODES.length)` :45. |
| H6 `revision/page.tsx:40-42`, `[docId]/page.tsx:75-76,141-143` | **Verified** | |
| H7 `corrections.ts:8-21` | **Verified** | |
| H8 `corrections.ts:77-86` | **Verified** | |
| H9 `lib/server/review.ts:73-103` | **Verified** | |
| H10 `motivo_aprobacion.sql:42-47,73-81` | **Verified** | `actor_role` no nulo = cualquier miembro. Los roles son `owner/editor/reviewer` (`workspaces_memberships.sql:15`), así que «mismos roles que la cabecera» (REQ-010-16) se cumple por construcción. |
| H11 `motivo_aprobacion.sql:58-71,83-86`, `invitations_audit.sql:21` | **Verified** | Pero ver B3: el cálculo de `fields` tiene un efecto que la spec no contempla. |
| H12 `csv.ts:9-26,38-41,53-74` | **Verified** | 15 columnas, `categoria` al final con el comentario citado. |
| H13 `local.ts:345-357, 368, 484-490` | **Verified** | Pero la spec omite `local.ts:483` (`completeVatRate`), ver M5. |
| H14 `simulated.ts:25,38` | **Verified** | |
| H15 `messages/*`, `catalogos.test.ts` | **Verified** | Existen los espacios `reglas` (:454), `campos` (:440), `revisionDoc` (:372). El test comprueba paridad de claves, parámetros y sintaxis ICU. |
| H16 `embeddings/text.ts:24`, `review.ts:107-114` | **Verified** | |
| `next.config.ts:25` (REQ-010-24) | **Verified** | |
| `local.ts:10` (D7) | **Verified** | |
| `validation.ts:41` (Diferencias) | **Verified** | El resultado `skipped` no lleva `rules`. |
| `review.ts:74` (`no_data`) | **Verified** | |
| `csv.ts:24` (precedente `categoria`) | **Verified** | |
| `AGENTS.md:10` regla 5 | **Unknown** | No se contrastó la línea exacta. |
| Ficheros de test citados | **Verified (existen)** | `rules.test.ts`, `csv.test.ts`, `review-service.test.ts`, `audit-actions.test.ts`, `theme.test.ts`, `accesibilidad.spec.ts`, `stub/fixtures.mts` (duplica `RULE_CODES` en :27), `datos.spec.ts:13`. Sus contenidos no se leyeron. |
| Referencias a requisitos ajenos | **Verified** | REQ-B4-01, B4-06, B5-03/04/06/07 y D1/D4 de spec 005 existen con el sentido citado. «D1 spec 004» es la tolerancia de 0,05. ADR-0014 §3 (solo datos de prueba) es correcto. |
| `tests/eval` «8+ casos» | **Verified** | Hay 10 casos en `cases.json`. |

No hay citas falsas. Hay dos desfases menores de número de línea (H1, H3).

## 2. Hallazgos

### Bloqueantes

**B1 · REQ-010-03 y REQ-010-06 rompen documentos v1 y contradicen su propio criterio de aceptación.**
- Evidencia: `lib/validation/rules.ts:42` hoy da `vat_rate` = `ok` si `rate !== null`, aunque `net_amount` o `vat_amount` sean null. REQ-010-03 solo deriva un cubo cuando están **los tres** (`net`, `vat_rate`, `vat_amount`). REQ-010-06 da `ok` solo «si hay al menos un cubo».
- Fallo: un v1 con `vat_rate=8,1` y `vat_amount=null` pasa de `ok` a `fail` en `vat_rate`. Eso incumple el CA de REQ-010-03 («mismo resultado que antes») y REQ-010-08, y crea confirmaciones obligatorias nuevas en documentos ya en bandeja.
- Cambio: definir `vat_rate` como `ok` si existe `vat_rate` de cabecera permitido **o** algún cubo; `fail` solo si no hay ninguno. Añadir un test de regresión con `vat_rate` presente y `net`/`vat` nulos. Lo mismo para `vat_amount`: especificar el comportamiento cuando `vat_amount` o `net_amount` es null y hay cubos, porque hoy cualquier null da `fail` (`rules.ts:43`) y la spec no dice qué pasa en la combinación.

**B2 · Campo obligatorio u opcional: la spec dice las dos cosas.**
- Evidencia: REQ-010-01 lo define «con confianza, como el resto». El riesgo R2 dice «campo opcional al leer». El esquema es `strictObject` (`schema.ts:22`) y `effectiveInvoice`, `validation.ts` y `applyCorrections` (`corrections.ts:85`, `invoiceExtraction.parse`) usan el mismo esquema.
- Fallo: con campo requerido, un v1 deja de parsear (`effectiveInvoice` devuelve null, la pantalla queda sin datos). Con campo opcional, el tipo `InvoiceExtraction` cambia y `doubtfulFields` / `requiredConfidence` / `Object.entries(data)` de la pantalla (`[docId]/page.tsx:77-80`) tienen que tratar una clave ausente.
- Cambio: decidir en la spec: `vat_breakdown` opcional (`.optional()`) en el esquema de lectura; los borradores nuevos (v2) siempre lo escriben. Dejar escrito cómo se comporta `doubtfulFields` cuando falta. Definir también qué es «sin desglose»: `null`, `[]` y clave ausente; hoy son tres estados y REQ-010-13 CA solo habla de `[]`.

**B3 · REQ-010-18 y REQ-010-22 («sin migración») son incompatibles con un documento v1: cada guardado registraría `vat_breakdown` como campo corregido.**
- Evidencia: `motivo_aprobacion.sql:61-68` compara `p_reviewed -> k -> 'value'` con `v_base -> k -> 'value'` para cada clave de `p_reviewed`. Si `p_reviewed` trae `vat_breakdown` (JSON `{value: null|[…], confidence}`) y la base v1 no tiene la clave, el lado izquierdo es un `jsonb` no nulo (`'null'` o `'[]'`) y el derecho es `NULL` SQL; `IS DISTINCT FROM` da verdadero.
- Fallo: guardar un v1 sin tocar nada crea `document.corrected` con `fields:["vat_breakdown"]`. Incumple el CA «guardar sin tocar líneas ni desglose no añade `vat_breakdown`» y rompe el test RLS de REQ-010-18 si el fixture es v1. Además, `applyCorrections` (`corrections.ts:77-85`) pone confianza 1 a todo campo presente en el formulario. Si la pantalla muestra el cubo **derivado** (REQ-010-03) y lo reenvía, se persiste con confianza 1 y desaparece la duda (choca con REQ-010-03 «sin persistirlo» y con R8).
- Cambio: elegir una de dos y escribirla: (a) la app **no incluye** `vat_breakdown` ni `lines` en `reviewed` si el usuario no los cambió respecto a lo vigente (comparación en el servidor, incluido el cubo derivado), y el test RLS usa un fixture v1; o (b) una migración aditiva que trate la clave ausente como `null` JSON. Mientras no se elija, REQ-010-22 no se puede afirmar. El plan debe llevar el test RLS con base v1.

### Mayores

**M1 · Incoherencia cabecera/desglose sin regla (REQ-010-04).** La spec fija `vat_rate = null` con ≥2 tipos, pero no dice si el servidor **sobrescribe** lo que la persona escribió en `vat_rate`, ni qué se comprueba cuando hay **un solo cubo** cuyo tipo difiere del `vat_rate` de cabecera. Ninguna regla (REQ-010-06/07/09) cruza `vat_rate` con los cubos. Cambio: requisito explícito (normalización en servidor o regla `fail` en `vat_rate`/`vat_breakdown`) con CA para: un cubo a 2,6 y cabecera 8,1; dos cubos y cabecera 8,1; edición de `vat_rate` de cabecera cuando ya hay desglose guardado (¿cuál manda?). Si se sobrescribe, el audit marcaría `vat_rate` como cambiado sin que la persona lo tocara; decirlo.

**M2 · Confianza 1 en filas no tocadas (REQ-010-15).** El código actual pone confianza 1 a **todo campo enviado** (`corrections.ts:79-83`); la migración lo reconoce (`motivo_aprobacion.sql:58-60`). La spec dice «los campos editados pasan a 1, los no tocados conservan». Con un formulario que reenvía todas las filas, `lines` y el desglose quedarían siempre a 1 y `low_confidence` se apagaría sin que nadie corrigiera nada. Cambio: definir «editado» como «distinto de lo vigente» para estos dos campos, con CA.

**M3 · Sin forma definida del formulario ni centinela de «lista vacía» (REQ-010-13/14/24).** El servidor hoy recibe `Record<string,string>` de 11 claves fijas (`actions.ts:59-63`). Para filas hay que fijar el formato de claves (`lineas.N.campo`), el tope de índice, el orden y qué pasa con huecos. Además, «vaciar todas las filas guarda una lista vacía» no se distingue de «el formulario no mandó líneas» (cliente en caché, JS roto). Riesgo de borrado accidental. Cambio: campo oculto de presencia (`lines_present=1`) y CA con índices fuera de rango (p. ej. `lineas.100000.importe`), descartados por el servidor. REQ-010-24 dice «un envío con campos de más se descarta» sin decir si se rechaza todo o se ignoran los sobrantes.

**M4 · Lector de validación v1+v2 solo descrito para dos consumidores.** `validationResult` es `strictObject` con `schema_version` literal y `rules.length(RULE_CODES.length)` (`validation/schema.ts:45`). Hay al menos estos lectores: `revision/page.tsx`, `[docId]/page.tsx`, `lib/server/validation.ts`, `actions.ts` (`RULE_CODES` para `confirmed`), `tests/rls/validation.test.ts`, `tests/e2e/*`. Cambio: nombrar un único esquema de lectura (unión v1|v2) y exigir en la spec que **el de escritura sea siempre v2**. La confirmación de `fails` en `actions.ts` debe aceptar solo códigos v2. También, `skipped` (preexistente) sigue en «ilegible»: la spec lo deja a decisión de Vidal, y debería entrar en la tabla de decisiones.

**M5 · REQ-010-20 ignora `completeVatRate` y la detección ambigua de «%».** `local.ts:483` rellena `vat_rate` desde `vat/net` cuando es null (confianza `derived`). Una mezcla puede caer dentro de ±0,05 de un tipo permitido (p. ej. 530 al 0 % + 470 al 8,1 % da 3,81 % → 3,8). El documento mixto saldría con un `vat_rate` equivocado. Además `readVatRate` (`local.ts:345-357`) recorre cualquier línea con «%» (un «Rabatt 2.6 %» daría falso mixto). Cambio: con ≥2 tipos detectados, anular también `completeVatRate`; acotar «tipo detectado» a líneas con etiqueta de IVA; añadir ambos casos a `tests/eval/`.

**M6 · `lines_total` (REQ-010-10) sin definir si `amount` es unitario o total de línea.** R4 recoge IVA incluido o no, pero no precio unitario × cantidad. `local.ts:388` guarda lo que lee. Con cantidad 3 y precio 10, la suma sería 10 en vez de 30 y daría `warn` espurio. Es solo aviso, pero el criterio de la spec («suma de importes») queda sin base. Cambio: declarar que `amount` es total de línea (decisión de producto) o añadir R-nuevo (Unknown) y mantener el `warn`.

**M7 · EARS mal formados.** REQ-010-03 («WHERE …» para una condición de estado, que sería WHILE o IF), REQ-010-13 («WHERE el rol y el estado lo permiten»: WHERE es para variantes de producto, no para rol/estado), REQ-010-12 («THE reglas nuevas»). REQ-010-22 es una restricción de proceso («git diff no toca…»), no un requisito de comportamiento verificable en tests. Cambio: reescribir como WHILE/IF, y mover REQ-010-22 a una sección «Restricciones» con comprobación en CI (`git diff --stat -- supabase/migrations`).

### Menores

- **m1 · Tolerancia y suma de cubos (D3).** Con 4 cubos, cada uno puede estar ±0,05 y la suma de IVA ±0,05 contra la cabecera: coherente con D3, pero conviene un CA con 3–4 cubos redondeados (p. ej. +0,04 cada uno) para fijar que `vat_amount` falla aunque cada cubo pase. Verified que `amountsMatch` es inclusivo en céntimos (`amounts.ts:9`).
- **m2 · Notas de crédito (importes negativos en totales).** REQ-010-05 deja los totales ≥ 0; una nota de crédito suiza real tiene totales negativos. Declararlo fuera de alcance en la tabla «No entra».
- **m3 · Doble de e2e.** `tests/e2e/stub/supabase-stub.mts:275-278` calcula `fields` comparando `JSON.stringify` del campo entero (incluida la confianza), distinto de la base real (solo `value`). El e2e no reproduciría B3 ni la regla de «solo valor». Añadir al plan: alinear el doble o no usarlo como evidencia de REQ-010-18.
- **m4 · REQ-010-19.** El CSV es `;` separado y `neutralize` solo mira `= + - @` (`csv.ts:40`); `iva_desglose` empieza siempre por dígito, así que no hay inyección. Pero ADR-0015 §1 llama a las cabeceras «contrato técnico»: indicar que se añadirá al final y que importadores por posición no se ven afectados (Unknown: no se sabe si Vidal o algún cliente importa por nombre).
- **m5 · REQ-010-23 «revisión de logs» no es automatizable.** Cambio: test que espíe `console.error` en los caminos nuevos y compruebe que no contiene descripciones ni importes de prueba. La respuesta de `invalid_fields` por fila (`actions.ts`) devuelve nombres de campo; que devuelva **índices**, nunca el texto de la fila.
- **m6 · D9 y numeración de ADR.** La enmienda de ADR-0011/ADR-0015 sin ADR nuevo es coherente con la enmienda anterior (ADR-0011 `Enmienda 2026-12-08`). La constitución solo exige ADR para cambiar la constitución. Sin objeción; recoger en la tabla de D9 que no se usa el número 0016.
- **m7 · Cita desfasada de H1/H3** (ver §1).
- **m8 · Casos límite que faltan:** `rate=0` con `vat>0,05`; cubo con `net=0`; cubos con suma de `net` mayor que `net_amount` por más de 0,05 y `net_amount` null; descripción de línea con solo espacios (el esquema hace `trim().min(1)`); cantidad con coma decimal; línea con `amount` negativo y `quantity` 0; líneas duplicadas (válidas); documento en moneda EUR con tipo 8,1 (las reglas no distinguen moneda: ya anotado).

## 3. Contradicciones y compatibilidad

- **ADR-0011 §4** («campos de cabecera»): la spec lo reconoce y propone enmienda (D9). Correcto.
- **ADR-0013:** `audit_log` solo ids, acciones y nombres de campo; REQ-010-18 lo respeta (límite de 2048 bytes en `audit_log.details`, `invitations_audit.sql:21`; dos nombres caben). Verified.
- **ADR-0015 §1:** columna final añadida con precedente `categoria` (`csv.ts:24`). Compatible si se aprueba D6.
- **ADR-0012 §2 / AGENTS regla 5:** no aplican si se evita la migración; B3 puede obligar a una. Entonces habría que elegir (ya anotado en «Diferencias»).
- **Constitución §3.2, §4.1/§4.2, §5:** compatibles. `review_document` es solo para `service_role` (`review_export.sql:212-216`), por lo que la edición pasa siempre por el servidor y Zod (Verified).
- **Retención (ADR-0005):** `reviewed` es la misma columna; no hay tabla nueva. Unknown: no se leyó `retention_purge.sql` para confirmar que vacía `reviewed` entero.
- **Compatibilidad v1:** `schema_version` solo se guarda en metadatos que `effectiveInvoice` descarta (`corrections.ts:45,88-91`); nadie rechaza por versión (Verified con búsqueda). El riesgo real es B2/B3, no la versión.

## 4. Seguridad y nDSG

- Permisos: la comprobación de pertenencia es del servidor y de `review_document` (`motivo_aprobacion.sql:42-44`). **Verified.** La UI usa `has_role(['owner','editor','reviewer'])`, que hoy equivale a cualquier miembro.
- Concurrencia: `for update` + `review_version` (`:38-47`) cubren REQ-010-17. **Verified.** Un guardado parcial no puede pasar: el RPC es atómico.
- Valores en logs/audit/validación: la spec lo prohíbe y el esquema de validación es estricto; sin hallazgo. Falta el test automatizado (m5).
- Tamaño: `p_reviewed` no tiene límite en la base; el límite es el de Server Actions (4,4 MB en Vercel) más Zod. Aceptable, pero REQ-010-24 debe fijar el tope de bytes por descripción y el rechazo de índices fuera de rango (M3).
- Inyección CSV: sin hallazgo para `iva_desglose` (solo números y separadores). Las descripciones de línea no se exportan.
- Texto libre de las descripciones: pueden contener datos personales; ya ocurría con la extracción. Se guardan en `reviewed` bajo retención de 90 días (ADR-0005) y entran al embedding local tras aprobar (ADR-0012). Sin transferencia externa. Sin hallazgo, pero conviene una línea en R6.

## 5. Decisiones D1–D9

- D1–D6, D8, D9: coherentes con el código leído y con las alternativas descartadas.
- D2: la razón de descartar «guardar el tipo mayor» es débil («obliga a ampliar el esquema»); la verdadera razón es que ocultaría un IVA de otro tipo. Reformular.
- D4: bien justificada (aviso, no fallo); falta la ambigüedad unitario/total (M6).
- D7: coherente con `local.ts:10`, pero incompleta sin M5.
- Faltan en la tabla, por ser decisiones de Vidal y no del agente: (a) campo opcional frente a obligatorio (B2); (b) qué pasa con `skipped` (Diferencias); (c) si se acepta una migración aditiva si B3 la exige.

## 6. Viabilidad y riesgos omitidos

- Carga: 6 capas (esquema, reglas, correcciones, servicio, CSV, proveedor, UI) y 26 requisitos: **no cabe en 10 tareas sin dividir**. Sugerencia: plan en dos fases (1: esquema + reglas + validación v1/v2 + CSV + proveedor; 2: formulario de líneas/desglose, i18n, a11y, e2e).
- Riesgo omitido: estado en cliente del formulario con 50 filas y foco (REQ-010-26) es la parte más cara; la spec lo cubre con «formulario nativo»; falta decidir si usa JS para añadir/quitar filas (sin JS no hay «Añadir»).
- Riesgo omitido: el doble de Supabase de los e2e (m3).
- No hay PDFs mixtos reales (R3, Unknown): bien reconocido. La evaluación solo valida que **no se equivoca**, no que acierte.

## 7. Resumen de cambios mínimos para pasar a Apto

1. Corregir REQ-010-03/06 (B1) y definir `vat_amount`/`net_amount` nulos con desglose.
2. Fijar `vat_breakdown` opcional y los tres estados vacíos (B2).
3. Resolver B3: «no persistir si no cambió» o migración aditiva; añadir test RLS con base v1.
4. Añadir requisito de coherencia cabecera/desglose (M1) y «editado = distinto» (M2).
5. Especificar el formato del formulario, centinela de presencia y topes (M3).
6. Cerrar `completeVatRate` y falsos «%» en el proveedor `local` (M5) y reescribir EARS (M7).

---
© 2026 VIDAL ECOSYSTEM.
