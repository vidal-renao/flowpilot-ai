# Spec 010 · IVA mixto y líneas editables

- **Estado:** Borrador revisado (3.ª pasada), pendiente de aprobación de Vidal. Primera QA: `qa-especificacion.md` (B1–B3, M1–M7, m1–m8). Segunda revisión independiente: `qa-cierres.md` (N-1 a N-13). Tercera pasada: `qa-tercera-pasada.md` (M-1 a M-7). Ver «Hallazgos de QA». Sin implementar.
- **Agente:** `architect`. **Fecha:** 2026-12-18 (revisión tras QA: 2026-12-18).
- **Viene de:** Spec 004 (riesgo R3: facturas con varios tipos de IVA), spec 005 (D4: las líneas no se editan; REQ-B5-03, REQ-B5-06, REQ-B5-07). ADR-0010, ADR-0011, ADR-0012, ADR-0013, ADR-0014, ADR-0015; constitución §2, §3, §4, §5.
- **Convención de evidencias:** `archivo:línea` = leído en esta sesión (Verified). Lo que no lleva cita es Proposed o Unknown y así se marca.

## Objetivo
Una factura con varios tipos de IVA (8,1 / 2,6 / 3,8 / 0 %) deja de dar `fail` por ser mixta una vez corregida: el proveedor `local` no sabe leer el desglose (D7), así que una factura mixta llega a revisión con `vat_rate` en `fail`; la persona que revisa puede introducir el desglose y corregir las líneas, y tras guardar las reglas lo validan sin falso `fail`. Los documentos con desglose real se validan por tipo. Todo lo recalcula el servidor, sin IA y sin coste, y los documentos ya guardados con un solo tipo siguen funcionando sin tocarlos.

## Alcance
| Entra | No entra |
|---|---|
| Campo nuevo `vat_breakdown` (desglose por tipo) y `SCHEMA_VERSION` 2, compatible con documentos v1 | Tipo de IVA por línea (D1) |
| Reglas revisadas: `vat_rate`, `vat_amount`, `total_amount`; reglas nuevas `vat_breakdown` y `lines_total` | Tipos de IVA fuera de 8,1 / 2,6 / 3,8 / 0 % (p. ej. el 7,7 % anterior a 2024) |
| Editar líneas (añadir, quitar, modificar) y desglose en la pantalla de revisión | Reabrir documentos ya aprobados, rechazados o exportados (D8) |
| Formato del formulario con filas numeradas y centinelas de presencia (REQ-010-27) | Notas de crédito (totales negativos): `net_amount`, `vat_amount` y `total_amount` siguen ≥ 0 |
| Recálculo en el servidor, concurrencia y auditoría solo de nombres de campo | Editar el PDF, OCR, QR-factura (specs 011 y 013) |
| Export CSV: una columna final nueva `iva_desglose` (enmienda de ADR-0015) | Exportar las líneas; pain.001; bexio |
| Proveedor `local`: no inventa desglose y marca la duda (D7) | Parser de la tabla resumen de IVA del PDF (D7, spec posterior) |
| i18n DE/EN/ES, teclado y accesibilidad de lo nuevo | Reglas configurables por espacio |
| Tests: unitarios, RLS de regresión, e2e Playwright con el doble de Supabase | Migración de datos (backfill) de documentos antiguos |

## Estado real del código (base de la spec)
| # | Hecho | Evidencia | Estado |
|---|---|---|---|
| H1 | El esquema admite un único `vat_rate` (8,1/2,6/3,8/0) y un único `vat_amount`; `SCHEMA_VERSION = 1` | `lib/ai/schema.ts:5`, `:30` (`vat_rate`), `:31` (`vat_amount`) | Verified |
| H2 | `lines` es un campo con confianza único: `description` (1–200), `quantity` ≥ 0, `amount` ≥ 0 (puede ser null), máximo 50 | `lib/ai/schema.ts:10-19`, `:34` | Verified |
| H3 | `vat_amount` se compara con `net × rate / 100` y `total` con `net + vat`, ambos con tolerancia 0,05 (D1 spec 004) | `lib/validation/rules.ts:43-44`, `lib/validation/amounts.ts:4,8-15` | Verified |
| H4 | `vat_rate` es `fail` solo si es null; un tipo no permitido ya no llega a las reglas: el esquema lo rechaza al extraer (`schema_mismatch`) o al corregir (`invalid_fields`) | `lib/validation/rules.ts:42`, `lib/server/extraction.ts:106-108`, `lib/review/corrections.ts:63-67` | Verified |
| H5 | El resultado de validación es `strictObject` y exige exactamente `RULE_CODES.length` reglas; `VALIDATION_SCHEMA_VERSION = 1`. Un resultado antiguo de 11 reglas dejaría de parsear si se añaden códigos | `lib/validation/schema.ts:19,45` | Verified |
| H6 | La bandeja y el detalle leen `validation` con `safeParse`; si falla, la bandeja muestra «ilegible» y el detalle no muestra reglas ni «todo bien» | `app/(app)/panel/[id]/revision/page.tsx:40-42`, `.../[docId]/page.tsx:75-76,141-143` | Verified |
| H7 | Las correcciones editan 11 campos de cabecera; las líneas se excluyen expresamente (D4 spec 005) | `lib/review/corrections.ts:8-21` | Verified |
| H8 | Cada campo corregido pasa a confianza 1 y el resultado se revalida con `invoiceExtraction.parse` | `lib/review/corrections.ts:77-86` | Verified |
| H9 | El servidor parte de `reviewed ?? extracted`, aplica correcciones, pide el contexto de duplicado/IBAN, ejecuta `validateInvoice` y guarda por `review_document` | `lib/server/review.ts:73-103` | Verified |
| H10 | `review_document` solo exige ser miembro (cualquier rol); rechaza si el documento no está en `revision` o la versión no coincide (`conflict`); guarda `reviewed` entero | `supabase/migrations/20261208120000_motivo_aprobacion.sql:42-47,73-81` | Verified |
| H11 | La auditoría guarda solo los nombres de las claves cuyo `value` cambió (`document.corrected` → `fields`); `details` ≤ 2048 bytes | `.../20261208120000_motivo_aprobacion.sql:58-71,83-86`; `.../20261030001629_invitations_audit.sql:21` | Verified |
| H12 | El CSV tiene 15 columnas fijas, con `iva_tipo` e `iva` únicos; `categoria` se añadió al final «para no mover las columnas que ya importa alguien»; no exporta líneas; neutraliza `= + - @` | `lib/export/csv.ts:9-26,38-41,53-74` | Verified |
| H13 | El proveedor `local` devuelve el primer porcentaje permitido que encuentra (en cualquier línea con `%`) como `vat_rate`; si no hay, `completeVatRate` lo deriva de IVA/neto con tolerancia ±0,05; las líneas con `%` se descartan de `lines`; nunca devuelve algo que no cumpla el contrato (si no, `emptyExtraction`) | `lib/ai/providers/local.ts:345-357`, `:483` (`completeVatRate`, `:431-436`), `:368`, `:484-490` | Verified |
| H17 | `lines[].amount` es lo que el proveedor `local` lee de la línea, sin multiplicar por cantidad | `lib/ai/providers/local.ts:388-392` | Verified (QA) |
| H18 | El formulario ya exige JavaScript: se envía con `preventDefault` + `startTransition` | `app/(app)/panel/[id]/revision/[docId]/review-form.tsx:57-62` | Verified |
| H19 | El doble de Supabase de los e2e calcula `fields` comparando el campo entero (con confianza) con `JSON.stringify`, distinto de la base real (solo `value`) | `tests/e2e/stub/supabase-stub.mts:275-278` | Verified (QA) |
| H14 | El simulado genera un solo tipo (8,1 %) | `lib/ai/providers/simulated.ts:25,38` | Verified |
| H15 | Los textos de reglas, campos y revisión viven en `messages/{es,de,en}.json`, espacios `reglas`, `campos`, `revisionDoc`; hay tests de paridad de catálogos | `messages/es.json`, `tests/i18n/catalogos.test.ts` (existe; contenido no leído) | Verified (existencia) / Unknown (alcance exacto del test) |
| H16 | Las descripciones de línea alimentan el texto del embedding (se genera tras aprobar; local, sin red) | `lib/embeddings/text.ts:24`, `lib/server/review.ts:107-114` | Verified |

## Requisitos

### Esquema y compatibilidad
**REQ-010-01.** THE esquema de extracción SHALL incorporar un campo `vat_breakdown` (con confianza, como el resto) cuyo valor es una lista de 0 a 4 «cubos» `{ rate, net, vat }`, uno por tipo de IVA, con `rate` ∈ {8,1; 2,6; 3,8; 0} y `net`, `vat` con el mismo formato de importe que `net_amount` (≥ 0, 2 decimales); `SCHEMA_VERSION` SHALL pasar a 2; el campo SHALL ser **opcional al leer** (D10) y los borradores v2 SHALL escribirlo siempre.
- CA: un desglose con dos cubos del mismo tipo, un tipo fuera de la lista o más de 4 cubos no pasa `invoiceExtraction`.
- CA: un objeto v1 (sin la clave) pasa `invoiceExtraction`; un borrador v2 siempre lleva la clave y `SCHEMA_VERSION` = 2 en sus metadatos.
- CA: «sin desglose» tiene tres representaciones equivalentes: clave ausente (v1), `value: null` y `value: []`. Todo el código las trata igual (cierra B2).
- CA: `doubtfulFields` y `requiredConfidence` ignoran una clave ausente, y `doubtfulFields` NO marca `vat_breakdown` como dudoso cuando su valor es `null` o `[]` (no hay nada dudoso en «sin desglose»); `lines` conserva su comportamiento actual.

**REQ-010-02.** WHEN se lee un documento guardado con `schema_version` 1 (sin `vat_breakdown`), THE app SHALL aceptarlo y tratarlo como «sin desglose», sin reescribir `extracted` ni `reviewed`.
- CA: un borrador v1 de los fixtures actuales sigue pasando `effectiveInvoice` (`lib/review/corrections.ts:94`) y `buildExport`.
- CA: no existe ninguna sentencia de actualización masiva de documentos (sin backfill).

**REQ-010-03.** WHILE un documento no tiene desglose real (los tres estados vacíos de REQ-010-01), THE lógica de lectura SHALL ofrecer, solo para pantalla y CSV, un cubo derivado en memoria con `net_amount`, `vat_rate` y `vat_amount` cuando los tres están presentes, sin persistirlo; las reglas SHALL ignorar ese cubo derivado y evaluar el documento exactamente como antes de esta spec (cierra B1).
- CA: para documentos sin desglose real, `vat_rate`, `vat_amount` y `total_amount` dan el mismo resultado que hoy en una tabla de regresión que incluye `vat_rate` presente con `vat_amount` o `net_amount` null (hoy `vat_rate` = `ok`, `vat_amount` = `fail`).
- CA: «desglose real» = `vat_breakdown.value` es una lista no vacía.

**REQ-010-04.** WHILE un documento tiene desglose real, THE servidor SHALL fijar él mismo el `vat_rate` de cabecera: el tipo común si todos los cubos lo comparten y `null` si hay dos o más tipos, descartando sin error cualquier `vat_rate` enviado por el formulario; la pantalla SHALL mostrar ese campo como solo lectura con el texto «calculado del desglose» (cierra M1, D2).
- CA: un cubo a 2,6 con cabecera 8,1 enviada → se guarda 2,6; dos cubos con cabecera 8,1 enviada → se guarda `null`.
- CA: el `vat_rate` fijado por el servidor lleva confianza 1 cuando el desglose cambió en esa petición, y conserva la confianza vigente si el desglose no cambió (N-7); así `low_confidence` no avisa de un valor ya confirmado por el desglose.
- CA: si la persona vacía un desglose real guardado, `vat_rate` conserva el último valor fijado y su confianza (no se borra) y vuelve a ser editable (M-4).
- CA: sin desglose real, `vat_rate` de cabecera sigue siendo editable como hoy.
- CA: `vat_rate` aparece en `audit_log` solo si su valor efectivo cambió, aunque lo haya fijado el servidor (la persona no lo tocó pero cambió por su desglose; es el comportamiento esperado).
- CA: la regla `vat_breakdown` (REQ-010-09) marca como `fail` un documento con desglose real y cabecera incoherente (p. ej. salido de un proveedor), de modo que ninguna incoherencia pasa sin aviso.

**REQ-010-05.** THE importe de una línea (`lines[].amount`) SHALL admitir valores negativos (descuentos) hasta −100 000 000, con máximo 2 decimales, y `net_amount`, `vat_amount`, `total_amount` y los importes de los cubos SHALL seguir siendo ≥ 0 (D5; las notas de crédito quedan fuera, m2).
- CA: una línea `-25.00` pasa el esquema; un `net_amount` negativo no.
- CA: `amount` se interpreta como **total de la línea** (no precio unitario), D13.

### Reglas de validación
**REQ-010-06.** THE regla `vat_rate` SHALL dar `ok` si el `vat_rate` de cabecera es un tipo permitido **o** hay desglose real, y `fail` (campo `vat_rate`) en otro caso.
- CA: v1 con `vat_rate` presente y `vat_amount` null → `vat_rate` = `ok` (como hoy, B1).
- CA: factura con 8,1 % y 2,6 % y desglose completo (cabecera `null`) → `ok`; sin tipo ni desglose → `fail`.
- CA: un tipo no permitido sigue sin llegar a las reglas: se rechaza en el esquema (H4).

**REQ-010-07.** THE regla `vat_amount` SHALL aplicar, sin desglose real, la lógica actual sin cambios; con desglose real SHALL exigir `vat_amount` no nulo, comprobar cada cubo (`|vat − net × rate / 100| ≤ 0,05`) y que la suma de los IVA de los cubos coincida con `vat_amount` (≤ 0,05); en cualquier fallo, `fail` con campo `vat_amount`.
- CA: 1000,00 al 8,1 % (81,00) + 200,00 al 2,6 % (5,20) con `vat_amount` 86,20 → `ok`; con 86,40 → `fail`.
- CA: diferencia de 0,05 → `ok`; de 0,06 → `fail` (D3).
- CA: cuatro cubos, cada uno con +0,04 de redondeo, suma de IVA 0,16 por encima de la cabecera → `fail` aunque cada cubo pase (m1).
- CA: cubo con tipo 0 y `vat` > 0,05 → `fail`; cubo con `net` = 0 y `vat` = 0 → `ok`.

**REQ-010-08.** THE regla `total_amount` SHALL mantener su comportamiento (`|total − (net_amount + vat_amount)| ≤ 0,05`).
- CA: los tests existentes de `total_amount` pasan sin cambios.

**REQ-010-09.** THE regla nueva `vat_breakdown` SHALL dar `fail` (campo `vat_breakdown`) si hay desglose real y se cumple alguna de estas: la suma de los `net` de los cubos difiere de `net_amount` en más de 0,05; el `vat_rate` de cabecera es no nulo y distinto del tipo común de los cubos, o es no nulo con ≥ 2 tipos; y `ok` en otro caso, incluidos «sin desglose real» y `net_amount` null (nada con que cruzar; `total_amount` ya falla por el nulo).
- CA: cubos 1000,00 + 200,00 con `net_amount` 1250,00 → `fail`; con `net_amount` null → `ok` en esta regla.
- CA: un cubo a 2,6 y cabecera 8,1 → `fail`; dos cubos y cabecera 8,1 → `fail` (M1).

**REQ-010-10.** THE regla nueva `lines_total` SHALL dar, solo de aviso, `warn` (campo `lines`) si hay líneas con importe y su suma no coincide ni con `net_amount` ni con `total_amount` (≤ 0,05), y `ok` en cualquier otro caso (coincide con uno de los dos, no hay líneas o ninguna tiene importe) (D4, D13).
- CA: líneas 600,00 + 400,00 − 20,00 y neto 980,00 → `ok` (descuento incluido).
- CA: las líneas sin importe no cuentan en la suma; la regla nunca da `fail` y nunca impide aprobar.
- CA: 0 líneas → `ok`; 50 líneas → se evalúan igual; líneas duplicadas son válidas; línea con importe negativo y cantidad 0 es válida.

**REQ-010-11.** THE resultado de validación SHALL escribirse siempre como `VALIDATION_SCHEMA_VERSION` 2 con 13 reglas (las 11 actuales más `vat_breakdown` y `lines_total`), y `validationResult` (el nombre actual) SHALL pasar a ser el único esquema de lectura, la unión v1 (11 reglas) | v2 (13 reglas), mientras un esquema `validationWriteSchema` (v2 estricto) valida lo que escribe `lib/server/validation.ts`; el tipo `ValidationResult` (hoy `schema.ts:49`, usado por `rules.ts`) pasa a ser la unión, `validateInvoice` devuelve el tipo de escritura v2 y el recuento de reglas se valida **por versión** (v1 = 11, v2 = 13) en lugar de `.length(RULE_CODES.length)` (`schema.ts:45`) (cierra M4, N-9).
- CA: un `validation` v1 guardado se sigue mostrando en bandeja y detalle (no «ilegible») hasta que alguien guarde la revisión, momento en que se recalcula en v2.
- CA: todos los lectores (`revision/page.tsx`, `[docId]/page.tsx`, `lib/server/validation.ts`, `actions.ts`) usan ese esquema; `actions.ts` valida los `confirmed` contra los códigos v2 (superconjunto de v1).
- CA: `RULE_CODES` incluye los dos códigos nuevos y el nombre de campo `vat_breakdown` se añade a los admitidos (`lib/validation/schema.ts`); esta ampliación (con los tipos que la hacen compilar) va en T3, antes que la unión de lectura de T4 (M-1).
- CA: consumidores comprobados: `revision/page.tsx:40`, `[docId]/page.tsx:75`, `lib/server/validation.ts`, `tests/validation/rules.test.ts` (39, 95, 96), `tests/e2e/datos.spec.ts:34` y el doble `tests/e2e/stub/fixtures.mts`; `tests/rls/*` no parsean con Zod.
- CA: el doble e2e (`tests/e2e/stub/fixtures.mts`, que duplica `RULE_CODES`) y `tests/e2e/datos.spec.ts` se actualizan y siguen comprobando que coinciden con los reales.
- CA: las páginas `revision/page.tsx` y `[docId]/page.tsx` no cambian de importación (`validationResult`).
- CA: el resultado `skipped` preexistente NO se toca (D11); el `skipped` nuevo llevará `schema_version` 2 al subir la constante y seguirá viéndose «ilegible».

**REQ-010-12.** THE funciones de las reglas nuevas y de los auxiliares de desglose SHALL ser puras, sin IA, red ni base (REQ-B4-01), y SHALL devolver códigos y campos, nunca valores (REQ-B4-06).
- CA: existe un test que recorre `lib/validation/` y prohíbe imports de red, IA y base; no he podido confirmar que exista ya (la spec 004 lo da por hecho), así que T3 lo crea si falta (N-10).

### Edición en revisión
**REQ-010-13.** WHEN una persona con rol de propietario, editor o revisor abre un documento en estado `revision`, THE pantalla SHALL permitir añadir, quitar y modificar líneas (descripción, cantidad, importe), hasta 50, y editar el desglose de IVA (hasta 4 filas: tipo elegido de una lista cerrada, neto, IVA), dentro del mismo formulario y con los mismos botones Guardar y Aprobar (cierra M7).
- CA: tras Guardar, la pantalla muestra lo guardado y las reglas recalculadas.
- CA: el formulario muestra las filas guardadas (o, en un v1, el cubo derivado de REQ-010-03) más una fila vacía; añadir y quitar filas usa JavaScript, que el formulario ya exige (H18).

**REQ-010-14.** WHEN llega un envío con líneas o desglose, THE servidor SHALL normalizar los importes como los de cabecera (`1'081.00`, `1081,50`), validarlos con Zod en el borde y rechazar la petición entera si alguna fila no es válida, devolviendo **índice de fila y nombre de campo**, nunca el texto introducido.
- CA: una fila con importe `abc` → error de esa fila, no se guarda nada.
- CA: una fila totalmente vacía se ignora; una fila con solo importe y sin descripción es inválida (`description` obligatoria tras `trim`, H2); descripción de solo espacios → inválida; cantidad con coma decimal se acepta.
- CA: 51 líneas se rechazan; 5 cubos se rechazan.

**REQ-010-15.** WHEN se guarda o aprueba, THE servidor SHALL recalcular todas las reglas con los datos corregidos y el mismo contexto de duplicado/IBAN, e ignorar cualquier resultado de reglas enviado por el cliente.
- CA: test del servicio de revisión con dobles de `ReviewStore`, como los de `tests/review/review-service.test.ts`.
- CA: aprobar con un `fail` de `vat_amount` o `vat_breakdown` sin confirmar falla en el servidor (REQ-B5-04), y con confirmación y motivo de la lista fija se aprueba como cualquier otro `fail`.

**REQ-010-16.** WHILE un documento está en `revision`, THE servidor SHALL permitir editar líneas y desglose a los mismos roles que la cabecera (propietario, editor y revisor, D1 spec 005); los documentos `aprobado`, `rechazado` o ya exportados no se reeditan (D8).
- CA: un miembro de otro espacio no puede abrir ni guardar (RLS y pertenencia en `review_document`).
- CA: guardar sobre un documento aprobado devuelve `conflict` (comportamiento actual de la base, H10).

**REQ-010-17.** IF otra persona guardó, aprobó o rechazó el documento mientras estaba abierto, THEN THE app SHALL rechazar el guardado y pedir recargar, tanto si el cambio es de cabecera como de líneas o desglose (REQ-B5-07).
- CA: dos guardados con la misma `review_version`: el segundo recibe `conflict` y no se pierde nada de lo guardado por el primero.

**REQ-010-18.** WHEN el valor de `lines` o `vat_breakdown` cambia respecto a lo vigente, THE auditoría SHALL registrar esos nombres de campo en el `document.corrected` existente, y nunca descripciones, cantidades, importes ni tipos.
- CA: test RLS: tras cambiar solo una descripción de línea, `audit_log.details` es exactamente `{"fields":["lines"]}`.
- CA: **con un documento v1 como base** (sin `vat_breakdown`), guardar sin tocar líneas ni desglose no añade `lines` ni `vat_breakdown` a `fields` (B3).
- CA: no se crea ninguna acción de auditoría nueva (`tests/unit/audit-actions.test.ts` sigue verde).

**REQ-010-27.** THE formulario SHALL enviar líneas y desglose con claves `lines.<i>.description|quantity|amount` y `vat_breakdown.<i>.rate|net|vat` (`<i>` entero 0–49 y 0–3), más un campo oculto de presencia por grupo (`lines_present=1`, `vat_breakdown_present=1`); el servidor SHALL tocar cada grupo solo si su centinela está presente, ordenar por índice, admitir huecos y rechazar la petición entera si hay un índice fuera de rango o una clave **con prefijo `lines.` o `vat_breakdown.`** que no sea una de las admitidas; el resto de claves del formulario (`confirmed`, `approveReason`, ids, `intent`, `category`) no se ven afectadas (cierra M3, N-12).
- CA: sin centinela, el grupo no se toca (cliente en caché o JS roto no borra las líneas).
- CA: con centinela y todas las filas vacías, el grupo se interpreta como lista vacía y se aplica REQ-010-28 (si el vigente es `null`, `[]` o ausente, no hay cambio).
- CA: `lines.100000.amount` rechaza la petición (`invalid_request`), sin guardar nada.
- CA: descripción ≤ 200 caracteres; ≤ 50 × 3 + 4 × 3 campos; el cuerpo cabe en el límite de Server Actions (`next.config.ts:25`).

**REQ-010-28.** WHEN se guarda una revisión, THE servidor SHALL normalizar `lines` y `vat_breakdown` y compararlos con lo vigente, tratando `null`, `[]` y ausencia como equivalentes; SHALL **conservar el objeto vigente tal cual** (valor, confianza y ausencia de clave) cuando el valor normalizado es equivalente (el cubo derivado se compara con el estado **previo a la petición**, no con los importes de cabecera enviados en ella, M-5), y SHALL escribir el grupo con confianza 1 solo cuando cambió (cierra B3, M2, N-1, N-6, N-8).
- CA: guardar un v1 sin tocar nada deja `reviewed` sin clave `vat_breakdown`, con `lines` idéntico en valor y confianza y sin `lines` ni `vat_breakdown` en el audit.
- CA: documento con `lines` = `{value: null, confidence: 0}` (caso habitual de `local`, H17) + centinela y cero filas → `reviewed.lines` idéntico, `fields` sin `lines` y `low_confidence` intacto.
- CA: `vat_breakdown` `[]` frente a `null` o ausente = sin cambio.
- CA: vaciar el grupo de desglose cuando solo existía el cubo derivado (v1) = sin cambio: lo derivado nunca se persistió, así que no se persiste ni se audita nada.
- CA: reenviar las mismas filas con la confianza de `lines` en 0,6 mantiene `low_confidence` (la duda no se apaga sin cambios).
- CA: la comparación usa un orden canónico del desglose (tipo descendente) para no marcar cambios por reordenar.
- CA: la regla de confianza de la cabecera (todo campo enviado pasa a 1, `corrections.ts:77-86`) no se modifica; queda fuera de alcance.

### Salida y proveedores
**REQ-010-19.** THE exportación CSV SHALL mantener los 15 nombres y el orden actuales y añadir una columna final `iva_desglose` (ADR-0015, precedente de `categoria`), con el formato `tipo:neto:iva` por cubo separados por `|` (p. ej. `8.1:1000.00:81.00|2.6:200.00:5.20`), punto decimal y la misma neutralización de fórmulas; `iva_tipo` SHALL quedar vacío cuando el documento tiene dos o más tipos (D6).
- CA: documento de un solo tipo: `iva_tipo` como hoy y `iva_desglose` con un cubo; documento sin datos de IVA: ambas vacías.
- CA: las líneas no se exportan (H12); editar líneas no cambia ninguna columna del CSV salvo, indirectamente, los importes de cabecera.
- CA: la cabecera del CSV es fija y no se traduce (ADR-0015 §1). Los importadores que mapean por posición no se ven afectados por una columna final; si alguien importa por nombre, no está comprobado (Unknown, m4).
- CA: `tests/export/csv.test.ts` (hoy fija las columnas) se actualiza y cubre mixto, único, sin IVA y neutralización.

**REQ-010-20.** THE proveedor `local` SHALL NOT inventar ni persistir un desglose: con un solo tipo detectado deja `vat_breakdown` en `{value: null, confidence: 0}` (el cubo único se deriva en memoria, REQ-010-03) y `vat_rate` como hoy; con dos o más tipos distintos detectados SHALL dejar `vat_rate` y `vat_breakdown` sin valor y con confianza 0, anulando también la derivación de `completeVatRate` (`local.ts:483`), de modo que el documento llega a revisión humana con `vat_rate` en `fail` (D7, cierra M5, N-3).
- CA: «tipo detectado» = porcentaje permitido en una línea que no sea de descuento (se excluyen líneas con palabras de descuento: Rabatt, Skonto, remise, escompte, descuento; la lista exacta la fija el plan).
- CA: documento de un solo tipo: `vat_breakdown` null y `vat_rate` editable como hoy (no entra en modo «desglose real»).
- CA: fixture sintético con 8,1 % y 2,6 %: no sale un `vat_rate` de alta confianza equivocado.
- CA: fixture con 530,00 al 0 % + 470,00 al 8,1 % (IVA 38,07; `completeVatRate` daría 3,8 %): sale sin `vat_rate`.
- CA: fixture con «Rabatt 2.6 %» y un único tipo 8,1 %: sigue saliendo 8,1 % (no es falso mixto).
- CA: los 10 casos actuales de `tests/eval/` siguen al 100 % y se añaden los tres anteriores con su verdad esperada. La evaluación solo demuestra que no se equivoca, no que acierte con facturas reales (R3).

**REQ-010-21.** THE proveedor `simulated` SHALL producir `vat_breakdown` en `{value: null, confidence: 0}` (un solo tipo, sin cubo persistido), y los fixtures de contrato y e2e SHALL incluir al menos un documento mixto con un desglose real escrito a mano en el propio fixture.
- CA: `tests/contract/invoice-extraction.test.ts` y `tests/e2e/datos.spec.ts` siguen encajando cada borrador en `invoiceExtraction`.

**REQ-010-22 (restricción de proceso, no comportamiento).** La implementación SHALL NOT modificar `supabase/migrations/`: `extracted`, `reviewed` y `validation` son `jsonb` y `review_document` ya guarda el objeto completo (H10, H11); la compatibilidad con v1 la resuelve el servidor (REQ-010-28), no la base (D12).
- Comprobación: `git diff --stat main -- supabase/migrations` vacío en la revisión de cada fase.
- Condición de parada (D12), alcanzable: el `reviewed` real que produce `saveReview` para una base v1 se serializa en un fixture compartido (test de T6, que además falla si el fixture guardado difiere de lo que `saveReview` produce hoy, M-2) y se pasa a `review_document` en el test RLS de T7, que lo importa sin copiarlo; si ese par de tests no puede pasar sin cambiar la base, la tarea para y se pregunta a Vidal. No se escribe migración por iniciativa propia.
- CA (tests, sí verificable): añadido a `tests/rls/review-export.test.ts`, con una **base v1** (`extracted` sin `vat_breakdown`) y el fixture compartido de T6: `review_document` no audita `vat_breakdown` ni `lines`; un caso de contraste con `vat_breakdown: {value:null}` explícito **sí** lo audita (demuestra por qué el servidor debe omitirlo); rechaza a un no miembro y una versión antigua, y deja el audit `{"fields":["lines"]}` al cambiar solo una descripción.

**REQ-010-23.** THE feature SHALL NOT llamar a ninguna IA ni servicio externo, y ningún valor de línea, desglose o importe SHALL aparecer en logs, en `audit_log` ni en el resultado de validación (constitución §5.1 y §5.4; ADR-0013).
- CA: test que espía `console.error`/`console.log` en los caminos nuevos (revisión con filas válidas e inválidas en T6, CSV en T8, validación en T3) y comprueba que ninguna llamada contiene descripciones ni importes de prueba; los errores por fila devuelven índices y nombres de campo (m5).
- CA: el resultado de validación v2 sigue el esquema estricto de códigos y campos.
- Nota nDSG: las descripciones de línea pueden contener datos personales; se guardan en `reviewed` bajo la retención de 90 días (ADR-0005) y entran al embedding local tras aprobar (ADR-0012); sin transferencia externa.

**REQ-010-24.** WHEN llega la Server Action de revisión, THE servidor SHALL volver a autenticar al usuario (`requireUser`) antes de procesar líneas y desglose; los topes de tamaño están en REQ-010-27.
- CA: sin sesión, la acción no procesa nada.

### Interfaz, i18n y accesibilidad
**REQ-010-25.** THE textos nuevos (etiquetas de líneas y desglose, botones «Añadir línea», «Quitar», mensajes de fila inválida, textos de `vat_breakdown` y `lines_total` en `reglas`) SHALL existir en DE, EN y ES antes de fusionar a `main`; como las validaciones v2 de la Fase 1 ya emiten `vat_breakdown` y `lines_total`, la spec se entrega en un único PR (D14) para que `main` nunca tenga esos códigos sin su texto. Terminología suiza (MWST en alemán).
- CA: los tests de paridad de catálogos pasan; no hay literales en los componentes.
- CA: los mensajes de regla no incluyen valores.

**REQ-010-26.** THE edición SHALL poder hacerse solo con teclado, con etiquetas asociadas a cada campo de cada fila (nombre de fila incluido, p. ej. «Línea 3, importe»), foco que se mueve a la fila nueva al añadir y al botón «Añadir» al quitar, errores por fila con `aria-invalid` y `role="alert"`, y sin scroll horizontal a 1280 px.
- Implementación: T11 y T12; prueba: T14.
- CA: e2e con Playwright que añade, edita y quita líneas solo con teclado; el test de accesibilidad existente (`tests/e2e/accesibilidad.spec.ts`) cubre la pantalla con el formulario ampliado.
- CA: colores solo con los tokens de `app/globals.css` (el test `tests/unit/theme.test.ts` sigue verde, contraste AA).

## Casos límite
| Caso | Comportamiento esperado |
|---|---|
| Factura con 0 líneas | Válida. `lines_total` = `ok`. Se puede guardar y aprobar (muchos recibos no tienen detalle) |
| Líneas sin importe | No cuentan en la suma; si ninguna tiene importe, `lines_total` = `ok` |
| 50 líneas (máximo H2) | Se guardan; la 51ª se rechaza al añadir (interfaz) y en el servidor (REQ-010-14) |
| Centavos de redondeo | Tolerancia fija de 0,05 por comparación (D1 spec 004, D3); no se acumula por número de tipos |
| Redondeo suizo a 5 céntimos del total | Lo cubre la tolerancia de `total_amount` (REQ-010-08); no hay regla nueva |
| Descuento o Skonto | Línea con importe negativo (REQ-010-05); `lines_total` lo suma; el neto sigue ≥ 0 |
| Tipo de IVA no permitido | Rechazado por el esquema al extraer y al corregir (H4); no se puede guardar. 7,7 % queda fuera de alcance |
| Moneda EUR | Mismas reglas y misma tolerancia en EUR; las reglas actuales no distinguen moneda (`lib/validation/rules.ts`); sin conversión |
| Documento ya aprobado, rechazado o exportado | No se reedita (REQ-010-16, D8) |
| Documento antiguo v1 | Se lee sin migrar (REQ-010-02/03); validación v1 sigue mostrándose (REQ-010-11) |
| Desglose con un solo cubo | Equivale al modelo actual: `vat_rate` = tipo del cubo |
| Dos cubos con el mismo tipo | Rechazado por el esquema (REQ-010-01) |
| Desglose sin neto de cabecera | `vat_breakdown` = `ok` (nada que cruzar); `required_fields` ya exige total, no neto |
| Documento sin datos extraídos | Sin cambios: solo rechazar (`no_data`, `lib/server/review.ts:74`) |
| Dos personas editan a la vez | Gana la primera; la segunda recibe `conflict` (REQ-010-17) |
| Cubo con tipo 0 y IVA > 0,05 | `vat_amount` = `fail` (REQ-010-07) |
| Cubo con `net` = 0 y `vat` = 0 | Válido |
| Cubos con suma de netos distinta de `net_amount`, o `net_amount` null | Distinta → `vat_breakdown` `fail`; null → `ok` (REQ-010-09) |
| Descripción de línea de solo espacios | Inválida tras `trim` (REQ-010-14) |
| Cantidad con coma decimal (`2,5`) | Aceptada |
| Línea con importe negativo y cantidad 0 | Válida |
| Líneas duplicadas | Válidas |
| Envío sin centinela de presencia / con índice fuera de rango | No se toca el grupo / se rechaza la petición (REQ-010-27) |
| Guardar un v1 sin tocar líneas ni desglose | No cambia `reviewed` en esos campos ni el audit (REQ-010-28) |
| Precio unitario en lugar de total de línea | `lines_total` puede dar un aviso espurio (D13, R10) |
| Nota de crédito (totales negativos) | Fuera de alcance (m2) |

## Estrategia de validación (TDD)
1. **Rojo primero**, por capas: esquema (compatibilidad v1/v2) → reglas puras → correcciones (`parseCorrections` de líneas/desglose) → servicio de revisión → CSV → proveedor `local` → interfaz.
2. **Unitarios** (`tests/validation`, `tests/review`, `tests/export`, `tests/ai`): casos válido, inválido y límite de cada regla; documentos v1 como regresión; fixtures mixtos nuevos; propiedad «ninguna salida de validación contiene valores».
3. **RLS** (`tests/rls/review-export.test.ts`): REQ-010-22, REQ-010-18 y REQ-010-17, con roles owner/editor/reviewer y un espacio ajeno. Se ejecuta con `npm run test:rls` contra Postgres desechable.
4. **e2e Playwright** con el doble de Supabase (`tests/e2e/`); antes se alinea el doble con la base real (H19) o se declara que no es evidencia de REQ-010-18 (m3): factura mixta se corrige y aprueba; edición de líneas con teclado; conflicto por versión; CSV descargado con `iva_desglose`; a11y.
5. **Evaluación** (`tests/eval/`): caso mixto nuevo con verdad esperada; el resto no regresa.
6. **Evidencia** al cerrar: `docs/qa/AAAA-MM-DD-spec-010.md` con salida de `npm run verify`-equivalente (lint, tipos, vitest, RLS, e2e) y capturas de la pantalla con datos de prueba.
7. Una factura mixta de ejemplo debe poder generarse con datos inventados (nunca facturas reales, ADR-0014).

## Decisiones de Vidal
Columna «Decisión» = **Propuesta** del agente `architect`; no es decisión de Vidal hasta que la apruebe. Las alternativas quedan descartadas solo si Vidal acepta la propuesta.

| # | Pregunta | Decisión | Alternativa descartada |
|---|---|---|---|
| D1 | ¿Cómo se representa el IVA mixto? | **Propuesta:** campo nuevo `vat_breakdown` con un cubo `{tipo, neto, IVA}` por tipo (máx. 4). Las líneas no llevan tipo | Tipo de IVA por línea: el proveedor `local` descarta hoy las líneas con `%` y no podría leerlo; más campos por fila para editar |
| D2 | ¿Qué vale `vat_rate` de cabecera con desglose real? | **Propuesta:** lo fija el servidor desde el desglose (tipo común, o `null` con ≥ 2 tipos) y la pantalla lo muestra de solo lectura; sin desglose real sigue editable (REQ-010-04) | Guardar el tipo mayor o un valor «mixto»: ocultaría un IVA de otro tipo y el importador lo leería como único. Dejar la cabecera libre: permite incoherencias entre cabecera y desglose |
| D3 | ¿Tolerancia con varios tipos? | **Propuesta:** 0,05 CHF fija en cada comparación (cada cubo, suma de IVA, suma de netos, total) | 0,05 × número de cubos: hasta 0,20 con 4 tipos, contradice el espíritu de D1 (spec 004) |
| D4 | ¿Suma de líneas frente al neto: error o aviso? | **Propuesta:** solo **aviso** (`lines_total`), que acepta coincidir con el neto o con el total, porque no sé si los importes de línea van con o sin IVA y hay descuentos y redondeos | `fail`: bloquearía facturas legítimas y obligaría a confirmar un motivo cada vez |
| D5 | ¿Se admiten descuentos? | **Propuesta:** importes de línea negativos permitidos; los totales siguen ≥ 0 | Mantener líneas ≥ 0: un descuento haría fallar la extracción entera (`schema_mismatch`) |
| D6 | ¿Cómo sale el desglose en el CSV? | **Propuesta:** columna final `iva_desglose` (`8.1:1000.00:81.00\|2.6:200.00:5.20`); `iva_tipo` vacío si es mixto. Enmienda breve de ADR-0015 | Una fila por tipo: rompe «una fila = un documento» y el marcado de exportados. Ocho columnas fijas por tipo: se rompe el día que cambie un tipo |
| D7 | ¿El proveedor `local` aprende a leer el desglose, y escribe un cubo cuando solo ve un tipo? | **Propuesta:** no a ambas cosas. Con un solo tipo no escribe cubo (se deriva en memoria, REQ-010-03); con ≥ 2 deja `vat_rate` y `vat_breakdown` sin valor y lo corrige una persona. Parser de la tabla resumen: spec aparte, con más casos en `tests/eval/` | Escribir un cubo con un solo tipo: el documento entraría en modo «desglose real», `vat_rate` pasaría a solo lectura y habría que corregir en dos sitios. Parser ahora: sin PDFs reales de facturas mixtas es adivinar el formato, contra «nunca se inventa un valor» (`local.ts:10`) |
| D8 | ¿Se puede reeditar un documento aprobado o exportado? | **Propuesta:** no. Quien necesite corregir un aprobado lo rechaza o espera a una función de «reabrir» con su propia spec | Reabrir ahora: afecta a la exportación ya hecha, al IBAN recordado y al embedding; mucho más alcance |
| D9 | ¿Enmienda de ADR-0011 §4 (corregir «campos de cabecera»)? | **Propuesta:** una enmienda corta de ADR-0011 que añada líneas y desglose, y otra de ADR-0015 (D6), sin ADR nuevo y sin usar el número 0016 (reservado al VPS). Sigue el precedente de la enmienda de 2026-12-08 | ADR nuevo completo: ninguna decisión de arquitectura cambia, solo se amplía el alcance |
| D10 | ¿`vat_breakdown` obligatorio u opcional en el esquema? | **Propuesta:** **opcional al leer** (los documentos v1 no lo tienen) y siempre escrito en los borradores v2 (REQ-010-01) | Obligatorio: exigiría reescribir todos los documentos v1 (`extracted` y `reviewed`), un cambio masivo de datos sin necesidad |
| D11 | ¿Qué hacer con el resultado `skipped` (sin `rules`), que hoy se ve «ilegible»? | **Propuesta:** no tocarlo en esta spec; queda anotado como deuda preexistente (Diferencias) | Arreglarlo de paso con una tercera rama del esquema de lectura: obliga a cambiar el resumen de la bandeja y a ampliar tests fuera del alcance |
| D12 | Si la compatibilidad v1 no se pudiera resolver en el servidor, ¿se acepta una migración aditiva (tratar la clave ausente como `null` en `review_document`)? | **Propuesta:** no hace falta ahora (REQ-010-28 lo resuelve en el servidor). La condición de parada es que el par de tests T6 (fixture del `reviewed` real) + T7 (RLS con base v1) no pueda pasar; entonces la tarea para y te pregunta, y se elegiría entre `AGENTS.md:10` y ADR-0012 §2 | Migración desde ya: toca una función `security definer` crítica sin necesidad demostrada |
| D13 | ¿`lines[].amount` es total de línea o precio unitario? | **Propuesta:** total de línea, como lo lee el proveedor `local` (H17); si una factura da precio unitario, el aviso `lines_total` lo hará visible | Precio unitario × cantidad: el proveedor no lo calcula y habría que reinterpretar todos los datos existentes |
| D14 | El plan tiene 17 tareas y el prompt maestro dice «máximo 10 por plan». ¿Vale un plan dividido en Fase 1 (10) y Fase 2 (7), con un único PR para toda la spec? | **Propuesta:** sí: un plan, dos fases de ≤ 10 tareas, revisión independiente al cierre de cada fase y un solo PR y merge al final (así `main` no queda con códigos de regla sin texto, N-4). Mover los textos `reglas.*` a la Fase 1 daría 11 tareas | Dos planes separados (`plan-fase-1.md` y `plan-fase-2.md`) o un PR por fase: obligan a partir la entrega de i18n o a fusionar `main` incoherente |
| D15 | ¿En qué orden aterrizan las specs 010 y 011, que ambas amplían el resultado de validación? (coincide con la D13 de la spec 011) | **Propuesta:** 010 primero: v2 con 13 reglas; 011 después: v3 con 19 y lector por versión. Con ese orden **no se bloquea ninguna tarea de la 010**; si Vidal elige el inverso, cambian la versión y el recuento en T3, T4, T6, T7 (si su fixture lleva `validation`) y T10 | 011 primero: obligaría a rehacer en la 010 la versión, el recuento y los fixtures ya preparados |

## Diferencias detectadas
No resueltas aquí; se anotan para Vidal.

| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Edición de líneas | Spec 005 D4 y ADR-0011 §4: «las líneas no» se corrigen | Esta spec las hace editables | D9: requiere enmienda del ADR-0011 si Vidal aprueba |
| Columnas del CSV | ADR-0015 §1: «cabeceras fijas… contrato técnico» y «no requiere cambio de código» | REQ-010-19 añade una columna final | D6/D9: el precedente de `categoria` (`lib/export/csv.ts:24`) apoya una columna final; Vidal decide |
| Migraciones | `AGENTS.md:10`, regla 5: nunca aplicar migraciones en remoto sin petición explícita | ADR-0012 §2: las aditivas se aplican sin preguntar y se informa después | No aplica mientras se cumpla REQ-010-22 (sin migración, D12); si apareciera una, hay que elegir antes de aplicarla |
| Numeración de ADR | `MEMORY.md` reserva el ADR-0016 para el VPS («se escribe cuando lo elija») | Esta spec no necesita ADR nuevo (D9) | Si Vidal prefiere ADR nuevo, el número debe asignarse con esa reserva en cuenta |
| Resultado `skipped` | `lib/server/validation.ts:41`: `{schema_version, skipped, auto_approvable}` sin `rules` | `lib/validation/schema.ts:45` exige `rules`: la bandeja lo mostraría «ilegible» (H6) | Preexistente y fuera de alcance (D11): REQ-010-11 no lo cambia |
| Spec 004 R3 | «Facturas mixtas darán `fail` y van a revisión» | ADR-0010: «darán `fail` hasta ampliar el esquema» | Esta spec es esa ampliación; al cerrarla se marca R3 como cerrado |
| Resultado de validación v2 (coordinación con la spec 011) | Esta spec (REQ-010-11): `VALIDATION_SCHEMA_VERSION` 2 con **13** reglas (11 + `vat_breakdown` + `lines_total`) | Spec 011: condicional según el orden de aterrizaje (`011/spec.md`, su D13): si aterriza **después** de la 010, v3 con 19 reglas (13 + 6); si aterrizara **antes**, v2 con 17 (11 + 6) y entonces la 010 pasaría a v3 con 19 | **Decisión de coordinación pendiente (D15), no resuelta aquí.** Propuesta: lector único por versión y 010 primero (v2, 13 reglas), 011 después (v3, 19 reglas, lector v1\|v2\|v3). Ambas specs tocan `RULE_CODES`, `validationResult` y los dobles e2e |
| Ámbitos de `AGENTS.md` | `AGENTS.md`: `validation` = `lib/validation/**`, `api` = `app/api/**` y `lib/server/**`, `ui` = `app/(app)/**` y `components/**`, `security` = `docs/SECURITY.md` | El plan asigna T5 (`validation`) a `lib/review/corrections.ts`, T8 (`api`) a `lib/export/csv.ts`, T13 (`ui`) a `messages/*.json` y T15 (`security`) a `docs/qa/` | Fuera de la tabla de ámbitos. **No se decide aquí: se pide reparto a Vidal/coordinador** (señalado en `plan.md` y `tasks.md`) |
| Confianza al guardar | `corrections.ts:77-86` y `motivo_aprobacion.sql:58-60`: todo campo enviado pasa a confianza 1 | REQ-010-28: en `lines` y `vat_breakdown` solo lo que cambió | Distinto tratamiento a propósito para no apagar `low_confidence`; la cabecera no se toca |

## Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | Añadir códigos a `RULE_CODES` rompe la lectura de validaciones v1 (H5, H6) | Verified (por lectura de código) | REQ-010-11: lector v1+v2 y test con fixture v1 |
| R2 | Esquema estricto (`strictObject`): un documento v1 deja de parsear si el campo nuevo es obligatorio | Verified (por lectura de código) | REQ-010-01/02 y D10: opcional al leer; test con fixtures v1 |
| R3 | Formato de facturas mixtas reales (tabla resumen, orden, redondeo por tipo) | Unknown: no hay PDFs mixtos en el repo | D7: sin parser; recoger ejemplos sintéticos antes de la spec del parser |
| R4 | Los importes de línea pueden ir con o sin IVA | Unknown | D4: aviso, coincide con neto o con total |
| R10 | `amount` puede ser precio unitario en algunas facturas | Unknown | D13: aviso, no error |
| R11 | Un guardado de un v1 sin cambios audite o persista claves nuevas (B3) | Verified (por lectura del SQL) | REQ-010-28 y test RLS con base v1; D12 si no bastara |
| R12 | El doble de Supabase de los e2e calcula `fields` distinto de la base real (H19) | Verified (QA) | Alinearlo o no usarlo como evidencia de REQ-010-18 (tarea T10) |
| R5 | Formulario más grande: tamaño del cuerpo y complejidad de estado en cliente | Proposed | REQ-010-24; formulario nativo con filas numeradas, sin estado global |
| R6 | Editar descripciones de línea cambia el texto del embedding (sugerencia de categoría); las descripciones pueden contener datos personales | Verified (H16) | Sin transferencia externa (local, ADR-0012); retención de 90 días (ADR-0005); el vector se genera tras aprobar |
| R7 | Tipos de IVA vigentes (spec 004 R2) | Verified en spec 004; sin revalidar hoy | Revisar si cambian; el tipo antiguo 7,7 % queda fuera |
| R8 | Que el desglose editado «cuadre a mano» y dé falsa seguridad | Proposed | El `fail` de `vat_amount` y `vat_breakdown` sigue exigiendo confirmación con motivo (REQ-B5-04); `low_confidence` no se apaga solo |
| R9 | Que `AGENTS.md` regla 5 y ADR-0012 §2 se contradigan si aparece una migración | Verified (ver Diferencias) | REQ-010-22 y D12 evitan la migración |

## Hallazgos de QA (`qa-especificacion.md`)
| Hallazgo | Estado | Dónde se cierra |
|---|---|---|
| B1 · `vat_rate`/`vat_amount` de v1 con nulos | Cerrado | REQ-010-03 (reglas ignoran el cubo derivado), 06, 07 |
| B2 · opcional u obligatorio; estados vacíos | Cerrado (decisión D10) | REQ-010-01, 02 |
| B3 · audit y confianza de `vat_breakdown` en un v1 | Cerrado (decisión D12) | REQ-010-28, 18, 22 |
| M1 · coherencia cabecera/desglose | Cerrado (decisión D2) | REQ-010-04, 09 |
| M2 · confianza 1 en filas no tocadas | Cerrado | REQ-010-28 |
| M3 · formato del formulario, centinelas, topes | Cerrado | REQ-010-27, 14 |
| M4 · lectores de validación v1+v2 | Cerrado (D11 deja `skipped`) | REQ-010-11 |
| M5 · `completeVatRate` y falsos «%» | Cerrado | REQ-010-20 |
| M6 · `amount` unitario o total | Cerrado como decisión D13 y riesgo R10 | REQ-010-05, 10 |
| M7 · EARS mal formados; REQ-010-22 | Cerrado | REQ-010-03, 12, 13, 16, 22, 24 |
| m1 · cuatro cubos | Cerrado | REQ-010-07 |
| m2 · notas de crédito | Cerrado (fuera de alcance) | Alcance, REQ-010-05 |
| m3 · doble e2e | Cerrado (tarea y riesgo R12) | Estrategia 4, R12 |
| m4 · importadores del CSV | Cerrado (Unknown anotado) | REQ-010-19 |
| m5 · test automático de logs; índices en errores | Cerrado | REQ-010-23, 14 |
| m6 · D9 y numeración | Cerrado | D9 |
| m7 · citas desfasadas H1/H3 | Cerrado | H1, H3 |
| m8 · casos límite que faltan | Cerrado | Casos límite |

### Segunda revisión (`qa-cierres.md`)
| Hallazgo | Estado | Dónde |
|---|---|---|
| N-1 · `lines` null frente a `[]` | Cerrado | REQ-010-28, 27 |
| N-2 · fixture compartido T6↔T7 y condición de parada de D12 | Cerrado | REQ-010-22, D12, T6, T7 |
| N-3 · cubo único del proveedor | Propuesto (decide Vidal, D7); REQ-010-20/21 ya reformulados | REQ-010-20, 21, D7 |
| N-4 · textos `reglas.*` entre fases | Cerrado en el texto (PR único); la elección es D14 | REQ-010-25, D14, plan |
| N-5 · reasignación de revisores | Cerrado | tasks.md (cierres de fase) |
| N-6 · equivalencia en REQ-010-28 | Cerrado | REQ-010-28 |
| N-7 · confianza de `vat_rate` fijado | Cerrado | REQ-010-04 |
| N-8 · vaciar el cubo derivado | Cerrado | REQ-010-28 |
| N-9 · nombre del esquema de lectura | Cerrado | REQ-010-11, T4 |
| N-10 · test de importaciones | Cerrado como tarea (T3 lo crea si falta) | REQ-010-12, T3 |
| N-11 · espía de logs | Cerrado | REQ-010-23, T3, T8 |
| N-12 · «clave desconocida» | Cerrado | REQ-010-27 |
| N-13 · REQ-010-26 sin tarea, ciclo T11↔T12, 17 tareas, ámbitos | a, b: cerrados; c: decisión D14; d: señalado, **sin resolver** (pide reparto) | tasks.md, plan.md, Diferencias |
| Coordinación con la spec 011 (v2 con 13 frente a 17 reglas) | **Pendiente** (decisión de coordinación) | Diferencias detectadas |

### Tercera pasada (`qa-tercera-pasada.md`)
| Hallazgo | Estado | Dónde |
|---|---|---|
| M-1 · orden T3/T4 y bloqueo por la 011 | Cerrado en el texto; el orden de aterrizaje es decisión de Vidal (D15) | REQ-010-11, T3, T4, plan |
| N-9 (parcial) · tipo `ValidationResult` y recuento por versión | Cerrado | REQ-010-11, T3, T4 |
| M-2 · fixture T6↔T7 desfasado | Cerrado | REQ-010-22, T6, T7 |
| M-3 · T12 depende de textos de T13 | Cerrado | T12, T13, plan |
| M-4 · `vat_rate` al vaciar el desglose | Cerrado | REQ-010-04 |
| M-5 · estado con el que se compara el cubo derivado | Cerrado | REQ-010-28 |
| M-6 · Objetivo frente a REQ-010-20 | Cerrado | Objetivo |
| M-7 · texto «011: 17 reglas» | Cerrado | Diferencias detectadas, plan |

---
© 2026 VIDAL ECOSYSTEM.
