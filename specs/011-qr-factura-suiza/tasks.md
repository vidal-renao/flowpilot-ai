# Tareas · Spec 011

Estado: `[ ]` pendiente · `[~]` en curso · `[x]` hecho. Un agente por tarea; **el revisor independiente nunca es quien implementó**. Todo sin hacer; nada se ejecuta antes de la aprobación de Vidal (spec, plan, D1–D14, Q1). Estado: `Borrador revisado (3.ª pasada), pendiente de aprobación de Vidal`.

Formato por tarea: ID · agente · requisitos · **test que falla primero** · archivos · criterio de hecho · revisor independiente. Los ámbitos fuera de `AGENTS.md` están en `plan.md` (asignación provisional).

## Fase 1 · Verificación y núcleo (T1–T8)

- [ ] **T1** `architect` · **Puerta: verificar el estándar SIX** · REQ-011-05 a 12, 23; R2
  - Test primero: no aplica (tarea documental). Entregable: tabla «Unknown → Verified/Descartado» con página y versión de la guía.
  - Hace: leer la IG QR-bill vigente (Vidal aporta el PDF o permite `www.six-group.com`) y cerrar: juego de caracteres, límite en bytes, `0.00`, vigencia de `K`, líneas omitibles, matriz QR-IBAN/referencia, versión 0200 vs vigente. Actualiza `spec.md` §4 y los CA afectados.
  - Archivos: `specs/011-qr-factura-suiza/spec.md`, `estudio-tecnico.md`.
  - Hecho: ningún «Unknown — verificar contra SIX» sin cerrar o sin motivo escrito; fuente citada con versión.
  - Revisor: `qa`.

- [ ] **T2** `devops` · **Puerta: límites reales de Vercel Hobby (solo lectura)** · REQ-011-03, 44; R1, R14, D10, D11 · *requiere permiso explícito de Vidal*
  - Test primero: no aplica. Entregable: `vercel inspect <url> --json` (`timeout` y `memorySize`) del despliegue de producción actual y confirmación de los límites de Hobby en la documentación; **sin desplegar ni cambiar nada**.
  - Archivos: `docs/qa/` (evidencia).
  - Hecho: `maxDuration` y memoria de Hobby con fuente; se confirma o ajusta D10.
  - Revisor: `security`.
  - Nota: medir el lector en Preview es T10, porque necesita el código.

- [ ] **T3** `qa` · **Fixtures de QR-facturas sintéticas y generador** · REQ-011-02, 03, 13 a 18, 45; spec §6.1
  - Test primero: `tests/eval/qr-fixtures.test.ts` comprueba que cada caso de §6.1 existe, es determinista y cumple el resultado esperado declarado en `cases.json`; falla porque no existe ninguno.
  - Archivos: `scripts/build-eval-fixtures.mts`, `tests/eval/cases.json`, `tests/eval/fixtures/*.pdf`, `tests/eval/README.md`, `package.json` (`qrcode` en `devDependencies`, D8).
  - Hecho: los 28 grupos de casos de §6.1 con su resultado esperado, incluidos bomba de imagen, ruido y damero 2000×2000, vectorial denso (50 000, 100 000 y 300 000 `re`), `batched` y `svgpath`, imagen única de 5000×5000 **en seis formas de pintado** (`q cm Do Q`, `bare`, `gs`, `fill`, `two_cm`, `clip`), un `q cm Q` vacío, un QR de 3 px/módulo en 2000×2000, logo vectorial, JPX/JBIG2, JavaScript embebido y cruz suiza dibujada; los 10 PDFs actuales no cambian de bytes; `npm run eval:fixtures` los regenera idénticos.
  - Revisor: `validation`.

- [ ] **T4** `validation` · **Parser Swiss QR y esquema `qr_bill`** · REQ-011-05 a 12, 17, 18, 42
  - Test primero: `tests/validation/qr-bill-parser.test.ts` con tabla de casos (cabecera, versión, charset, bytes, IBAN, importe, moneda, QRR/SCOR con los ejemplos Verified, `S` y `K`, contenido malicioso), espía de `console.*` sin subcadenas del payload y test de importaciones (ni red, ni IA, ni base de datos); fallan por no existir el módulo.
  - Archivos: `lib/validation/qr-bill/parser.ts`, `lib/validation/qr-bill/schema.ts`.
  - Hecho: todos los casos en verde; el parser no devuelve ni registra el payload; cada causa de `invalid` cubierta.
  - Revisor: `qa`.

- [ ] **T5** `validation` · **Reglas `qr_*`, esquema de validación por versión y tabla estado × regla** · REQ-011-19 a 25, 27, 28, 41, 43; D13
  - Test primero: ampliar `tests/validation/rules.test.ts` con las seis reglas; test de tabla 7 estados × 6 reglas (42 combinaciones, con `stored_invalid`); el resultado serializado no contiene valores del QR; la tabla de la spec 004 pasa sin cambios con `absent`; el esquema acepta cada versión anterior con su recuento; `tests/e2e/datos.spec.ts` falla con los códigos nuevos hasta actualizar el doble.
  - Archivos: `lib/validation/qr-bill/rules.ts`, `lib/validation/schema.ts`, `lib/validation/rules.ts`, `tests/validation/*`, `tests/e2e/stub/fixtures.mts` (copia de `RULE_CODES`, l.26-27), `tests/e2e/datos.spec.ts` (l.13).
  - Hecho: `npm test` verde incluido `tests/unit/validation-step.test.ts`; Playwright verde; el número de versión y el recuento de reglas siguen lo decidido en D13 (con la spec 010); `iban_qr` solo cambia con D6 = sí.
  - Depende de: decisión D13 de Vidal sobre el orden con la spec 010.
  - Revisor: `qa`.

- [ ] **T6** `api` · **Lector de QR con pdf.js y `jsqr`** · REQ-011-02, 03, 04, 13 a 16, 39, 40, 41, 44, 45, 46; R9, R11, R12
  - Test primero: `tests/unit/qr-reader.test.ts` con los fixtures de T3: decodifica cada formato de imagen; el prefiltro `pdf-lib` (D14) detecta imágenes > 4 Mpx en las seis formas de pintado ⇒ `unreadable/limit`, no `absent`, y un `q cm Q` vacío no avisa; QR de 3 px/módulo en 2000×2000 ⇒ `unreadable/not_decoded`; 100 000 y 300 000 `re` ⇒ `unreadable/limit` por tope de bytes inflados; ruido y damero 2000×2000 ⇒ `unreadable/limit` en el tiempo fijado; vectorial (fixtures 18, 19, 25) ⇒ `unreadable`; precedencia; sin red ni escritura a disco (espías); JavaScript embebido inerte; `attempt = 2` con `ai_calls ok` de un intento anterior ⇒ no se invoca y `retry_skipped`; `attempt = 2` sin ese registro (el intento 1 falló antes del lector) ⇒ el lector **sí** corre. Un test ancla el prefiltro (falla si `pdf-lib` o pdf.js cambian). La memoria **no** se mide dentro de vitest: arnés aparte.
  - Archivos: `lib/server/qr-reader.ts`, `package.json` (`jsqr`, y `pdf-lib` si D14 = sí), `next.config.ts` solo si el trazado de Vercel lo exige (tras T2).
  - Hecho: todos los estados y causas de §5.3 cubiertos; aislamiento en `worker_threads` solo si T2 lo confirma disponible (si no, D10 con 1 Mpx y R12 queda abierto para Vidal); ningún `console.*` con contenido; sin dependencias nativas nuevas.
  - Revisor: `security`.

- [ ] **T7** `api` · **Integración en extracción, validación y revisión** · REQ-011-01, 26, 29, 30, 36, 37, 38, 44
  - Test primero: ampliar `tests/unit/extraction.test.ts` (lector inyectado vía `ExtractionDeps`): `simulated` ⇒ `skipped`; sin borrador no se lee; un fallo del lector no cambia el resultado ni reintenta; orden proveedor → `recordAiCall(ok)` → lector → `save_extraction`; intento ≥ 2 no invoca el lector solo si hay `ai_calls` ok previo (lectura de `ai_calls`, sin migración; comprobar columnas y vía de lectura); ampliar los tests de `review`/`validation`: corregir con `reviewed` existente mantiene el `fail` de IBAN (fail-open de QA-4); `qr_bill` inválido en la base ⇒ `warn`; la Server Action «Usar valor del QR» ignora el valor del cliente y responde 403 sin permiso; sincronía de `META_KEYS`.
  - Archivos: `lib/server/extraction.ts`, `lib/server/validation.ts`, `lib/server/review.ts`, `lib/review/corrections.ts`, acción en el archivo de acciones de `app/(app)/panel/[id]/revision/[docId]/`.
  - Hecho: `extracted.iban/total_amount/currency/supplier_name` idénticos a los del proveedor tras leer un QR; `audit_log` solo con nombre de campo.
  - Revisor: `qa`.

- [ ] **T8** `ui` · **Pantalla de revisión, textos DE/EN/ES y accesibilidad** · REQ-011-33, 34, 35
  - Test primero: test de mensajes que exige las claves `qr_*` en `de`, `en` y `es`; ninguna regla `qr_*` en `ok` se muestra como «comprobada» si `qr_bill` no es `read` (estado derivado «no evaluada»); test de pantalla con todas las versiones del esquema; test de DOM con `creditor_name` hostil (texto, no elemento); test de ausencia de `dangerouslySetInnerHTML`; e2e de teclado con nombre accesible del botón; ancho a 1280 y 360 px; `theme.test.ts` sin regresión.
  - Archivos: `app/(app)/panel/[id]/revision/**`, `components/**`, `messages/{de,en,es}.json`.
  - Hecho: valor del campo y del QR lado a lado, botón con nombre accesible; traducciones alemanas marcadas para revisión humana antes de la demo.
  - Revisor: `qa`.

## Fase 2 · Medición y cierre (T9–T13)

- [ ] **T9** `db` · **Tests RLS y de purga de `qr_bill`** · REQ-011-31, 32
  - Test primero: `tests/rls/qr-bill.test.ts`: miembro lee `extracted->qr_bill`; usuario de otro espacio no; tras la purga, `extracted` es null y no queda rastro; falla hasta escribirse el caso.
  - Archivos: `tests/rls/qr-bill.test.ts`. **Sin migración** (D2); si Vidal elige la columna, esta tarea se amplía y necesita su decisión sobre la purga (spec §8).
  - Hecho: `npm run test:rls` verde contra Postgres desechable; sin escritura en Supabase remoto.
  - Revisor: `qa`.

- [ ] **T10** `devops` · **Medir el lector en un despliegue Preview** · REQ-011-03, 39, 44, 45; R1, R3, R11, R12, R14, D4, D10, D11 · *requiere permiso explícito de Vidal*
  - Entorno: **solo PDFs sintéticos** (los fixtures de T3); **no escribe en el Supabase compartido de Zúrich** (compartido con apps de clientes, constitución §3): se invoca el lector con un arnés sin base ni Storage, o con un entorno desechable; las variables del Preview las fija Vidal antes de desplegar; no es producción.
  - Test primero: no aplica. Entregable: tamaño de bundle, tiempo y pico de memoria de `/api/steps/extract` con fixtures normales, bomba, ruido, damero y vectorial denso; si `worker_threads` con `resourceLimits` funciona y acota la memoria real; frecuencia de `vector_suspected` y tasa de falsos avisos con logos vectoriales; **calibrar tope de 1 MB inflado y umbral de REQ-011-45 con 3–5 PDFs reales anonimizados que aporte Vidal (Pending; sin ellos, Unknown)**.
  - Archivos: `docs/qa/` (evidencia); ajustes de `next.config.ts` solo si lo exige el trazado.
  - Hecho: cifras reales para D10 y D11, umbral de REQ-011-45 calibrado y decisión D4 con datos; si no caben, se corta y se propone el plan B (spec nueva).
  - Revisor: `security`.

- [ ] **T11** `qa` · **E2E y aceptación** · todos los CA de usuario; spec §6.3
  - Test primero: `tests/e2e/qr-factura.spec.ts` (Playwright): subir un PDF con QR de IBAN distinto ⇒ aviso ⇒ «Usar valor del QR» ⇒ aprobar con motivo; un PDF sin QR sigue igual.
  - Archivos: `tests/e2e/**`, `docs/qa/AAAA-MM-DD-spec-011.md` (salidas de `npm test`, `test:rls`, `eval:extraction`).
  - Hecho: CA cumplidos con evidencia; la aceptación en el PC de Vidal queda **Pending** hasta que él la haga.
  - Revisor: `security`.

- [ ] **T12** `security` · **Revisión independiente final** · REQ-011-12, 18, 25, 29, 31, 34, 39; R8, R9, R12, R13
  - Alcance: revisa lo que **no** revisó antes: T3, T4, T5, T7, T8, T9 y T13 (más los intentos de abuso). **No** vuelve a revisar T2, T6, T10 ni T11, que ya revisó como revisor de esas tareas; para ellas, la revisión independiente es la de cada tarea, y el informe lo dice (sin presentarlo como una segunda revisión).
  - Test primero: lista de abusos reproducibles: QR con inyección, PDF bomba, `qr_bill` forjado con `reviewed`, valor del cliente en «Usar valor del QR», logs con contenido; cada uno con prueba o evidencia.
  - Archivos: `docs/SECURITY.md` (amenazas y riesgos nuevos), `docs/qa/`.
  - Hecho: sin hallazgos abiertos o con plan escrito; distingue «revisión propia» de «revisión independiente».
  - Revisor: `qa` (aprueba los cambios de `security`; `security` no aprueba los suyos). `qa` implementó T3 y T11 y no los revisa aquí: los cubre `validation` (T3) y `security` (T11).

- [ ] **T13** `architect` · **Documentación de cierre** · REQ-011-28, 31; compatibilidad §7
  - Test primero: no aplica. Entregable: línea de `qr_bill` en la tabla de ADR-0005; enmienda de ADR-0010 decisión 4 si D6 = sí; entrada en `docs/journal/AAAA-MM-DD.md`; `MEMORY.md` actualizado; ADR nuevo si T10 obliga al plan B.
  - Archivos: `docs/adr/`, `docs/journal/`, `MEMORY.md`.
  - Hecho: todo coincide con lo realmente verificado (etiquetas Verified/Pending); sin afirmar despliegue.
  - Revisor: `qa`.

---
© 2026 VIDAL ECOSYSTEM.
