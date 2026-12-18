# Tareas · Spec 011

Estado: `[ ]` pendiente · `[~]` en curso · `[x]` hecho. Un agente por tarea; **el revisor independiente nunca es quien implementó**. Todo sin hacer; nada se ejecuta antes de la aprobación de Vidal (spec, plan, D1–D10, Q1).

Formato por tarea: ID · agente · requisitos · **test que falla primero** · archivos · criterio de hecho · revisor independiente.

## Fase 1 · Verificación y núcleo (T1–T8)

- [ ] **T1** `architect` · **Puerta: verificar el estándar SIX** · REQ-011-05 a 12, 23; R2
  - Test primero: no aplica (tarea documental). Entregable equivalente: tabla «Unknown → Verified/Descartado» con página y versión de la guía.
  - Hace: leer la IG QR-bill vigente (Vidal aporta el PDF o permite `www.six-group.com`) y cerrar: juego de caracteres, límite en bytes, `0.00`, vigencia de la dirección `K`, líneas omitibles, matriz QR-IBAN/referencia, versión 0200 vs vigente. Actualiza `spec.md` §4 y los CA afectados.
  - Archivos: `specs/011-qr-factura-suiza/spec.md`, `estudio-tecnico.md`.
  - Hecho: ningún «Unknown — verificar contra SIX» sin cerrar o sin motivo escrito; fuente citada con versión.
  - Revisor: `qa`.

- [ ] **T2** `devops` · **Puerta: límites reales de Vercel Hobby (paso A, solo lectura)** · REQ-011-03; R1, D10 · *requiere permiso explícito de Vidal*
  - Test primero: no aplica. Entregable: `vercel inspect <url> --json` (campos `timeout` y `memorySize`) del despliegue de producción actual y confirmación de los límites de Hobby en la documentación; sin desplegar ni cambiar nada.
  - Archivos: `docs/qa/` (evidencia).
  - Hecho: `maxDuration` y memoria de Hobby con fuente; se confirma o ajusta la tabla de D10.
  - Revisor: `security`.
  - Nota: el paso B (medir el lector en Preview) es T10, porque necesita el código.

- [ ] **T3** `qa` · **Fixtures de QR-facturas sintéticas y generador** · REQ-011-02, 03, 13 a 18; spec §6.1
  - Test primero: `tests/eval/qr-fixtures.test.ts` que comprueba que cada caso de §6.1 existe, es determinista (mismos bytes al regenerar) y cumple el esperado declarado en `cases.json`; falla porque no existe ninguno.
  - Archivos: `scripts/build-eval-fixtures.mts` (campo `qrBill`), `tests/eval/cases.json`, `tests/eval/fixtures/*.pdf`, `tests/eval/README.md`, `package.json` (`qrcode` en `devDependencies`, D8).
  - Hecho: ≥ 22 casos más uno por formato de imagen y uno con cruz suiza dibujada; incluye los dos PDFs «bomba»; los 10 PDFs actuales no cambian de bytes; `npm run eval:fixtures` los regenera idénticos.
  - Revisor: `validation`.

- [ ] **T4** `validation` · **Parser Swiss QR y esquema `qr_bill`** · REQ-011-05 a 12, 17, 18, 42
  - Test primero: `tests/validation/qr-bill-parser.test.ts` con tabla de casos (cabecera, versión, charset, bytes, IBAN, importe, moneda, QRR/SCOR con los ejemplos Verified, `S` y `K`, contenido malicioso) y test de que no hay importaciones de red ni de IA; fallan por no existir el módulo.
  - Archivos: `lib/validation/qr-bill/parser.ts`, `lib/validation/qr-bill/schema.ts`.
  - Hecho: todos los casos de la tabla en verde; el parser no devuelve ni registra el payload; cobertura de causas de `invalid`.
  - Revisor: `qa`.

- [ ] **T5** `validation` · **Reglas `qr_*`, esquema de validación v2 y tabla estado × regla** · REQ-011-19 a 25, 27, 28, 41, 43
  - Test primero: ampliar `tests/validation/rules.test.ts` (patrón de las reglas actuales) con las seis reglas; test de tabla 6 estados × 6 reglas; test de que el resultado serializado no contiene valores del QR; test de que la tabla de la spec 004 pasa sin cambios con `absent`; test de que el esquema acepta v1 (11 reglas) y v2 (17).
  - Archivos: `lib/validation/qr-bill/rules.ts`, `lib/validation/schema.ts`, `lib/validation/rules.ts`, `tests/validation/*`.
  - Hecho: `npm test` verde incluido `tests/unit/validation-step.test.ts` (fija `schema_version: 1`); `iban_qr` solo cambia con D6 = sí.
  - Revisor: `qa`.

- [ ] **T6** `api` · **Lector de QR con pdf.js y `jsqr`** · REQ-011-02, 03, 04, 13 a 16, 39, 40, 41; R9, R12
  - Test primero: `tests/unit/qr-reader.test.ts` con los fixtures de T3: decodifica cada formato de imagen; vectorial y candidatos omitidos → `unreadable`; precedencia; PDF bomba < 1 s y por debajo del pico de memoria; sin llamadas de red (espía de `fetch`); cada opción pasada a `getDocument` existe en la versión instalada.
  - Archivos: `lib/server/qr-reader.ts`, `package.json` (`jsqr`), `next.config.ts` solo si el trazado de Vercel lo exige (a decidir tras T2).
  - Hecho: todos los estados y causas de §5.3 cubiertos; ningún `console.*` con contenido del documento; sin dependencias nativas nuevas.
  - Revisor: `security`.

- [ ] **T7** `api` · **Integración en extracción, validación y revisión** · REQ-011-01, 26, 29, 30, 36, 37, 38
  - Test primero: ampliar `tests/unit/extraction.test.ts` (lector inyectado vía `ExtractionDeps`): con `simulated` → `skipped`; sin borrador → no se lee; un fallo del lector no cambia el resultado; ampliar los tests de `review`/`validation`: corregir con `reviewed` existente mantiene el `fail` de IBAN (fail-open de QA-4); `qr_bill` inválido en la base → `warn`; Server Action «Usar valor del QR» ignora el valor del cliente y responde 403 sin permiso; test de sincronía de `META_KEYS`.
  - Archivos: `lib/server/extraction.ts`, `lib/server/validation.ts`, `lib/server/review.ts`, `lib/review/corrections.ts`, acción en `app/(app)/panel/[id]/revision/[docId]/actions.ts` (o el archivo de acciones existente).
  - Hecho: `extracted.iban/total_amount/currency/supplier_name` idénticos a los del proveedor tras leer un QR; `audit_log` solo con nombre de campo.
  - Revisor: `qa`.

- [ ] **T8** `ui` · **Pantalla de revisión, textos DE/EN/ES y accesibilidad** · REQ-011-33, 34, 35
  - Test primero: test de mensajes que exige las claves `qr_*` en `de`, `en` y `es`; test de pantalla con resultados v1 y v2; test de ausencia de `dangerouslySetInnerHTML`; test de contraste existente (`theme.test.ts`) sin regresión.
  - Archivos: `app/(app)/panel/[id]/revision/**`, `components/**`, `messages/{de,en,es}.json`.
  - Hecho: valor del campo y del QR lado a lado, botón con nombre accesible, 1280 y 360 px sin desplazamiento horizontal; traducciones alemanas marcadas para revisión humana antes de la demo.
  - Revisor: `qa`.

## Fase 2 · Medición y cierre (T9–T13)

- [ ] **T9** `db` · **Tests RLS y de purga de `qr_bill`** · REQ-011-31, 32
  - Test primero: `tests/rls/qr-bill.test.ts`: miembro lee `extracted->qr_bill`; usuario de otro espacio no; tras la purga, `extracted` es null y no queda rastro; falla hasta escribirse el caso.
  - Archivos: `tests/rls/qr-bill.test.ts`. **Sin migración** (D2); si Vidal elige la columna, esta tarea se amplía y necesita su OK por la purga.
  - Hecho: `npm run test:rls` verde contra Postgres desechable; sin escritura en Supabase remoto.
  - Revisor: `qa`.

- [ ] **T10** `devops` · **Medir el lector en un despliegue Preview (paso B)** · REQ-011-03; R1, R3, R11, R12, D10 · *requiere permiso explícito de Vidal*
  - Test primero: no aplica. Entregable: tamaño de bundle, tiempo y memoria de `/api/steps/extract` con los fixtures normales y los PDFs «bomba» en un Preview (Hobby, coste 0, no producción), más la frecuencia de `unreadable/vector_suspected` y la tasa de falsos avisos con logos vectoriales.
  - Archivos: `docs/qa/` (evidencia); ajustes de `next.config.ts` solo si lo exige el trazado.
  - Hecho: cifras reales para D10 y decisión D4 con datos; si no caben, se corta y se propone el plan B (spec nueva).
  - Revisor: `security`.

- [ ] **T11** `qa` · **E2E y aceptación** · todos los CA de usuario; spec §6.3
  - Test primero: `tests/e2e/qr-factura.spec.ts` (Playwright): subir un PDF con QR de IBAN distinto → aviso → «Usar valor del QR» → aprobar con motivo; PDF sin QR sigue igual.
  - Archivos: `tests/e2e/**`, `docs/qa/2026-MM-DD-spec-011.md` (salidas de `npm test`, `test:rls`, `eval:extraction`).
  - Hecho: CA cumplidos con evidencia verificable; aceptación en el PC de Vidal queda **Pending** hasta que él la haga.
  - Revisor: `security`.

- [ ] **T12** `security` · **Revisión independiente final** · REQ-011-12, 18, 25, 29, 31, 34, 39; R8, R9, R12
  - Test primero: lista de comprobaciones con intento de abuso reproducible: QR con inyección, PDF bomba, `qr_bill` forjado con `reviewed`, valor del cliente en «Usar valor del QR», logs con contenido; cada uno con prueba o evidencia.
  - Archivos: `docs/SECURITY.md` (amenazas y riesgos nuevos), `docs/qa/`.
  - Hecho: sin hallazgos abiertos o con plan escrito; revisión marcada como **independiente** (no implementó nada de la spec).
  - Revisor: `qa` (aprueba los cambios de `security`; `security` no aprueba los suyos).

- [ ] **T13** `architect` · **Documentación de cierre** · REQ-011-31; compatibilidad §7
  - Test primero: no aplica. Entregable: línea de `qr_bill` en la tabla de ADR-0005; enmienda de ADR-0010 decisión 4 si D6 = sí; entrada en `docs/journal/AAAA-MM-DD.md`; `MEMORY.md` actualizado; ADR nuevo si T10 obliga al plan B.
  - Archivos: `docs/adr/`, `docs/journal/`, `MEMORY.md`.
  - Hecho: todo coincide con lo realmente verificado (etiquetas Verified/Pending); sin afirmar despliegue.
  - Revisor: `qa`.

---
© 2026 VIDAL ECOSYSTEM.
