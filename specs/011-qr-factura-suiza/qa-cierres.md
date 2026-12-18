# QA de cierres · Spec 011 · QR-factura suiza (segunda revisión independiente)

- **Revisor:** segundo revisor independiente (roles `qa` + `security`). No redactó la spec ni hizo la primera QA. **Fecha:** 2026-12-18. **Rama:** `docs/fase-a-specs-010-013` (sin cambios de rama, sin commit; solo se escribe este informe).
- **Leído:** `qa-especificacion.md`, `spec.md` (revisada), `estudio-tecnico.md`, `plan.md`, `tasks.md`, `lib/validation/schema.ts`, `lib/validation/rules.ts`, `lib/server/validation.ts`, `lib/server/review.ts`, `lib/server/extraction.ts`, `lib/review/corrections.ts`, `lib/ai/providers/pdf-text.ts`, migraciones de `save_extraction` y purga, `next.config.ts`, `vercel.json`, constitución, `AGENTS.md`, ADR-0005/0012, y las specs 010 y 013 (por coherencia).
- **Etiquetas:** Verified (lo comprobé yo) · Reproduced (lo medí yo en el scratchpad) · Unknown · Proposed.
- **Reproducciones (fuera del repo):** `/tmp/claude-0/s/847178001754/scratchpad/qa011b/` (`mk.mjs`, `run.mjs`, `ops.mjs`, `jsq.mjs`, `jsq2.mjs`, `vec.mjs`, `runv.mjs`, `runt.mjs`), con `pdfjs-dist@6.5.438` y `jsqr`, Node 22.23.5, Linux x64.

## Veredicto: **Apto con cambios**

Los 16 hallazgos de la primera QA tienen requisito y criterio de aceptación (CA) en la spec, y 11 quedan bien cerrados. Pero **los dos bloqueantes (QA-1 y QA-2) están cerrados solo en parte**, y la reproducción muestra que el mecanismo central de REQ-011-03 no funciona como está escrito y que hay dos vías de denegación de servicio (DoS) que el presupuesto D10 no cubre (N1, N2, N3). Además hay un conflicto real con la spec 010 (N4). Ninguno obliga a rediseñar, pero **REQ-011-03, REQ-011-13, D10 y la versión del esquema deben corregirse antes de que Vidal apruebe**. El resto (parser, reglas, almacenamiento, RLS, UI) está listo.

## 1. Hallazgo → estado real

| QA | Cierre declarado | Estado real | Evidencia (`archivo:línea`) |
|---|---|---|---|
| 1 Bloq. · `absent` evadible | REQ-011-13/14/16/41, R9 | **Cerrado parcial** | REQ-013 (`spec.md:122-125`) exige «procesado entero», y REQ-014 (`:127`), 041 (`:141`) y la página 21 (REQ-003.4, `:82`) cierran cabeceras, página >20 y precedencia. Pero: (i) `vector_suspected` solo aparece en la lista de causas (`:120`), R3 y R9; ningún REQ define su detección, umbral ni CA (R9 `:313` admite que queda el vector «no sospechoso»), y el CA de REQ-013 (`:124`) no nombra el vector; el fixture 19 (`:247`) no declara resultado esperado. (ii) Una imagen sobre `maxImageSize` **desaparece de la lista de operadores** (N1, Reproduced): no puede contarse como candidata omitida. (iii) Una imagen cuadrada ≥ 100 px que jsQR no decodifica (girada, JPEG, bajo contraste) da `absent` sin cabeceras. La frase de §1 «“Sin QR” solo se afirma cuando… no había ninguno» (`:10`) sobreafirma: lo que se afirma es «ningún SPC decodificado en lo que se miró» (N5) |
| 2 Bloq. · límites no forzables | REQ-011-03, D10, fixtures bomba | **Cerrado parcial** | `maxImageSize` **sí funciona** (Reproduced, R1). Pero REQ-003.3 y su CA (`:81`, `:84`) no son alcanzables (N1); la cifra «≈ 0,05 s/Mpx» (`:83`, D10 `:284`) es falsa para contenido adversarial: 2,3–10,8 s/Mpx (N2, Reproduced); y `getOperatorList` sin tope consume 1,5 GB con un PDF de 3,4 MB (N3, Reproduced) |
| 3 May. · formatos de imagen | REQ-011-02 | **Cerrado** | `spec.md:72-76`: tres operadores y `kind` 1/2/3, un fixture por formato, `unsupported_image` ⇒ `unreadable`. Unknown: cómo se comportan `ImageMask`/inline bajo `maxImageSize`, y JPX/JBIG2 (`wasmUrl` existe en pdf.js, no se probó) |
| 4 May. · fail-open con `reviewed` | REQ-011-26 | **Cerrado** | `spec.md:187-189`. Verified en código: `saveReview` lee `extracted, reviewed` (`lib/server/review.ts`, `getDocument`) y valida `fixed` sin QR; `effectiveInvoice` descarta las claves meta (`lib/review/corrections.ts:88-91`) y `applyCorrections` termina en `invoiceExtraction.parse` (`:75`): `reviewed` nunca lleva `qr_bill`. Los clientes no pueden escribir `extracted`: solo `select` a `authenticated` (`supabase/migrations/20261105225600_document_intake.sql:298-306`) |
| 5 May. · estados y precedencia | REQ-011-13/15/16/41/42/43 | **Cerrado** (huecos menores) | Orden total `multiple > invalid > unreadable > read > absent` (`:141`): completo y sin ciclos. Hueco menor: `stored_invalid` (REQ-026) es un séptimo pseudo-estado que REQ-043 (6×6, `:163`) no recoge (N10); REQ-043 se apoya en `vector_suspected`, sin definir (N5) |
| 6 May. · charset, bytes, `K` | REQ-011-06/07/08, D9 | **Cerrado** | `:95-104`: estricto en IBAN, importe, moneda, referencia y cabecera; tolerante en texto libre; bytes; esquemas `S`/`K`. El CA de `K` es alternativo («se lee o se rechaza», `:104`) hasta que Vidal decida D9: aceptable, pero no es un CA cerrado |
| 7 May. · AGENTS vs ADR-0012 | §8, Diferencias, Q1 | **Cerrado** | `spec.md:268, 286, 291`: la contradicción se señala y no se resuelve; la alternativa descartada ya no se llama «aditiva». Nit: cita «constitución §3.5» para «lo no aditivo», pero §3.5 trata de borrar objetos (`docs/constitution.md:20`) y ADR-0012 §2 dice «borrar o modificar de forma destructiva» (N11) |
| 8 May. · fuente del texto | REQ-011-14 | **Cerrado** | `:127`: el lector llama a `getTextContent` en su propia apertura y bajo el presupuesto de REQ-003 |
| 9 Men. · `iban_qr` | REQ-011-28 | **Cerrado parcial** | `:195-196` exige `qr_iban_match` ok y enmienda de ADR-0010. La spec remite a «T9» (`:196`, `:261`), pero T9 es RLS (`tasks.md:120`); la enmienda es T13 (`tasks.md:144`) (N7) |
| 10 Men. · «Usar valor del QR» | REQ-011-29 | **Cerrado** | `:198-201`: lectura en servidor, 403 sin permiso, valor del cliente ignorado, auditoría solo con nombre |
| 11 Men. · transliteración | REQ-011-24 | **Cerrado** | `:181-182`, CA `Müller AG` ≈ `Mueller AG`. El orden «sin tildes» y «ä→ae» debe ser transliterar primero; el CA lo atrapa |
| 12 Men. · CA indeterminado `0.00` | REQ-011-10 | **Cerrado** | `:111`: pendiente de T1 y fuera del TDD |
| 13 Men. · CA de 36–38 | REQ-011-36/37/38 | **Cerrado** | `:228, 231, 234`, cada uno con CA |
| 14 Men. · migración citada | REQ-011-30 | **Cerrado** | `:205`. Verified: la sobrecarga vigente es `20261120180000_extraction_diagnostic.sql:29-39` (el `:30` de la spec apunta a la línea de parámetros) |
| 15 Men. · ADR-0005 | REQ-011-31 (T9) | **Cerrado parcial** | `:209`. El texto es correcto (Verified: `retention_purge.sql:144-146` pone `extracted = null`; `docs/adr/0005…:14` aún no menciona `qr_bill`, es lo esperado hasta T13), pero remite a T9 en vez de T13 (N7) |
| 16 Men. · cifras | Estudio §2 «nota de `qrcode`» | **Cierre falso (menor)** | `spec.md:339` cita una «nota de `qrcode`» en el estudio que no existe (`grep qrcode estudio-tecnico.md` solo da la línea de instalación). Moot, porque `qrcode` es `devDependency`, pero el cierre afirma algo que no está |
| §2 · extras | `isEvalSupported`, `@napi-rs/canvas` en el lock, WASM | **Cerrado** | Reproduced: `grep -c isEvalSupported pdf.mjs` = 0; `maxImageSize` 2, `enableScripting` 11, `useSystemFonts` 2, `disableFontFace` 18. REQ-039 (`:237`) ya usa solo opciones reales. Nit: el CA «cada opción existe» (`:238`) no es comprobable tal cual (pdf.js no rechaza opciones desconocidas); mejor un CA de comportamiento (el fixture bomba no se decodifica) (N15) |

## 2. Puntos críticos, con evidencia

### (a) ¿Hay camino que aún evada `absent`? **Sí.**
| Camino | ¿Cubierto? |
|---|---|
| QR vectorial **con** cabeceras de pago en texto | Sí (REQ-014) |
| QR vectorial **sin** cabeceras | **No definido**: `vector_suspected` sin REQ ni umbral (N5) |
| Imagen > 4 Mpx (con o sin cabeceras) | **Cobertura rota**: pdf.js no emite el operador (N1, Reproduced) ⇒ `absent` |
| Imagen no cuadrada o < 100 px | No es candidata por diseño (`:81`); si es no cuadrada y > 4 Mpx, desaparece igual (p. ej. un escaneo de página a 300 dpi: 8,7 Mpx). R7 lo reconoce solo para PDFs sin texto |
| Imagen cuadrada dentro de límites que jsQR no lee | `absent` sin cabeceras (límite de jsQR; Unknown con QR reales) |
| Página 21 | Cubierto (REQ-003.4, fixture 22) |
| Presupuesto de imágenes/Mpx agotado | Cubierto (`unreadable/limit`) |
| Estado `limit` | Resuelto: es causa de `unreadable` (`:120`), no estado |

**Tabla de precedencia:** completa y sin ciclos (orden lineal de 5 estados + `skipped` previo). Solo falta el pseudo-estado `stored_invalid` (N10).

### (b) Límites de recursos (Reproduced en el scratchpad)
| # | Medición | Resultado |
|---|---|---|
| R1 | `maxImageSize: 4_000_000` sobre PDF de 420 KB con imagen 12000×12000 | Sin límite: **2 010 ms y 944 MB** (RSS máx.). Con límite: **60 ms y 102 MB**. Para 4000×4000 (47 KB): 257 ms/207 MB → 60 ms/101 MB. **Funciona; reproducido** |
| R2 | Qué ve el lector con una imagen sobre el límite | `getOperatorList` devuelve solo `save transform restore`: **ni `paintImageXObject` ni `dependency`**. Con 4 Mpx exactos pasa (2000×2000); con `maxImageSize: 3999999` se descarta; con 3000×3000 gris (9 Mpx) también. El criterio es `ancho·alto > maxImageSize` |
| R3 | 3 imágenes de 2000×2000 RGB (12 Mpx, dentro de D10) | 178 MB de RSS máx. (línea base ≈ 100 MB): coherente con los 300 MB propuestos **para imágenes** |
| R4 | jsQR (síncrono) sobre 4 Mpx (2000×2000) | blanco 123 ms; ruido aleatorio **9,2 s**; damero de 1 px **43,1 s**; damero 1 px a 2 Mpx 7,3 s y a 1 Mpx 2,8 s; rayas 1,4 s; damero de 4 px 3,3 s. Sin temporizador posible (síncrono) |
| R5 | `getOperatorList` con vectorial (rectángulos `re f`, Flate) | 300 000 operadores (PDF de 683 KB): 1,6 s y **415 MB**. 1 500 000 operadores (PDF de **3,4 MB**, bajo el tope de 10 MB): **7,7 s y 1,57 GB**. El mismo PDF con `getTextContent` (lo que ya hace `local`): 0,8 s y 174 MB |

**Conclusión de (b):** el presupuesto D10 es coherente solo para el caso de imágenes decodificadas (R3). No es coherente para (i) imágenes adversariales dentro de 4 Mpx (R4), (ii) imágenes sobre el límite, que quedan invisibles (R2), ni (iii) contenido vectorial (R5, 3,4 MB ⇒ 1,5 GB y 415 MB con solo 683 KB, por encima de los 300 MB de D10). Un OOM en la función no lo captura REQ-004 (`try/catch`): la cola reintentaría el mismo PDF (ADR-0008) y se perdería la extracción completa, porque el lector va en el mismo paso que el proveedor (`lib/server/extraction.ts:84-97`).

### (c) `qr_bill` solo desde `extracted`: **cumple, con una condición**
- Verified: `runValidation` lee `documents.extracted` (`lib/server/validation.ts`, `getDraft`); `saveReview` lee `extracted, reviewed` y hoy valida `fixed` sin QR, así que T7 debe pasar `qr_bill` desde `doc.extracted` al contexto de `validateInvoice` (la spec lo dice en REQ-026, `:187-189`, pero `RuleContext` actual no tiene ese campo: es trabajo de T5/T7, correcto en `tasks.md:94,106`).
- `exports.ts` y `embeddings.ts` usan `effectiveInvoice`: no ven `qr_bill`, correcto. La Server Action «Usar valor del QR» (REQ-029) y la pantalla leen `extracted`.
- Condición: `qr_bill` ausente se trata como `absent` (`:189`): es fail-open para cualquier fila escrita sin pasar por el lector (documentos anteriores, o un build sin lector). Aceptable, pero T7 debe tener el test explícito para ambos casos (ya en `tasks.md:107`).

### (d) «Sin migración» y purga: **sigue cierto y honesto**
- Verified: `save_extraction` (ambas sobrecargas) solo exige `jsonb_typeof(p_extracted) = 'object'`; la purga pone `extracted = null` (`20261112120000_retention_purge.sql:144-146`); las funciones de duplicado e IBAN leen rutas concretas (`20261109114316_validation.sql:21-36, 64-80`) y `review_document` itera `jsonb_object_keys(p_reviewed)` (no `extracted`); RLS forzada sobre `documents`, sin permiso de escritura a `authenticated` (`20261105225600…:298-306`).
- La spec es honesta sobre `create or replace`: §8 (`:268`) lo reconoce como no aditivo, solo en la alternativa descartada. Matiz (N11): la cita a constitución §3.5 / ADR-0012 §2 habla de **borrar o modificar de forma destructiva**; reescribir sin atribuirles «lo no aditivo».

### (e) REQ-011-39 reformulado: **correcto, CA débil**
Usa solo opciones que existen (Reproduced). `isEvalSupported` no existe (0 coincidencias). Falta: el CA «cada opción existe» no es verificable por ejecución (pdf.js ignora opciones desconocidas); cámbiese por un CA de comportamiento (bomba no decodificada) (N15).

### (f) Coherencia con 010 y 013
- **010 ↔ 011: conflicto real (N4).** Spec 010 (`REQ-010-11`, `010…/spec.md:98`) escribe siempre `VALIDATION_SCHEMA_VERSION = 2` con **13** reglas y lee la unión v1(11)|v2(13). Spec 011 (`REQ-011-19`, `:166`) escribe `VALIDATION_SCHEMA_VERSION = 2` con **17** reglas y lee v1(11)|v2(17). Ambas tocan `lib/validation/schema.ts`, `RULE_CODES`, `.length(RULE_CODES.length)` (`schema.ts:45`), `lib/server/validation.ts` y `lib/review/corrections.ts`. La spec 011 **no menciona la 010** (`grep` sin coincidencias). Con la que se fusione segunda, «v2» significa dos conjuntos de reglas distintos: un resultado de 13 reglas no pasaría el lector de 17, o al revés. Además, el CA de REQ-013 («las mismas 11 reglas anteriores», `:123`) y REQ-043 («6×6») quedan desfasados si 010 llega antes.
- **013 ↔ 011: coherente.** 013 adopta la imagen embebida sin canvas (A1) y su fixture con QR es condicional a 011; no hay contradicción.
- **012:** sin relación.

## 3. Hallazgos nuevos

| # | Sev. | Hallazgo | Cambio sugerido |
|---|---|---|---|
| N1 | **Bloqueante** | `maxImageSize` descarta la imagen **antes** de emitir el operador (R2): REQ-003.3 («mirar ancho y alto del operador», `:81`) no puede ver las imágenes sobre el límite, y el CA «12000×12000 ⇒ `unreadable/limit`» (`:84`) fallaría. Un PDF cuyo único contenido es un QR-imagen > 4 Mpx da `absent` | Elegir un mecanismo que sí ve la imagen sin decodificarla: p. ej. prepaso que lea `Width`/`Height` de los XObject de imagen (parser mínimo o `pdf-lib`, MIT, JS puro, hoy no está en `package.json`), o declarar que todo recurso de imagen no emitido ⇒ `unreadable/limit`. Reescribir REQ-003.3 y su CA con ese mecanismo y añadir el test rojo en T6 |
| N2 | **Bloqueante** | jsQR no es «≈ 0,05 s/Mpx»: 2,3 s/Mpx (ruido) a 10,8 s/Mpx (damero) dentro del tope de 4 Mpx (R4); el presupuesto de 3 s «entre imágenes» no acota una sola llamada. Con 3 imágenes de 4 Mpx son minutos de CPU bloqueada por un PDF de ~100 KB | Ejecutar la decodificación en `worker_threads` con `terminate()` por tiempo (Unknown en Vercel Hobby; medir en T2/T10) y/o bajar el tope por imagen y reescalar antes de jsQR. Corregir REQ-003.5 y D10 (cifra medida, no supuesta); CA con fixtures «ruido 4 Mpx» y «damero 4 Mpx» ⇒ `unreadable/limit` en un tiempo fijo |
| N3 | **Bloqueante** | `getOperatorList` no tiene tope y D10 no lo cubre (R5): 3,4 MB ⇒ 7,7 s y 1,57 GB; 683 KB ⇒ 415 MB (> 300 MB de D10). El texto actual (`getTextContent`) es 9× más barato. Un OOM no lo recoge REQ-004 y la cola reintenta el mismo PDF | Añadir al presupuesto un tope de operadores/bytes descomprimidos por página, o aislar el lector en `worker_threads` con `resourceLimits` y `terminate()`; fixture «vectorial denso» (≥ 300 000 `re`) en §6.1; CA «sin 500 y sin reintento infinito» (el fallo es `unreadable/reader_error`). Fijar D10 con cifras medidas |
| N4 | **Mayor** | Conflicto de versión del esquema con la spec 010 (ver (f)): ambas fijan v2 con reglas distintas y ninguna se refiere a la otra. Además `tests/e2e/stub/fixtures.mts:27` duplica `RULE_CODES` y `tests/e2e/datos.spec.ts:13` exige igualdad con el real; la spec 011 no programa su actualización (la 010 sí, en su T10) y `npm test` no la ejecuta (Playwright) | Acordar un único orden: p. ej. v1=11, v2=13 (010), v3=19 (011), con lector por versión (`.length` por versión, no `RULE_CODES.length`), o fusionar el salto. Declarar en 011 la dependencia («rebasa sobre 010») en §7 y Diferencias; parametrizar los CA numéricos (17/36/«11 reglas»); añadir `fixtures.mts` y `datos.spec.ts` a T5/T11 |
| N5 | **Mayor** | `absent` significa «ningún SPC decodificado en lo que se miró», no «no había QR» (vector sin cabeceras, QR-imagen ilegible para jsQR, imagen no cuadrada grande). `vector_suspected` sin requisito, umbral ni CA (R9 y R11 lo posponen a T1) | Añadir un REQ con la detección (nº de operadores `re`/`constructPath` en una región cuadrada, umbral Proposed) y CA con los fixtures 18/19; declarar el resultado esperado de cada fixture; reescribir §1 (`:10`) y R9 con el límite real |
| N6 | Medio | `invalid` y `unreadable` solo dan `warn`, y un `warn` no exige motivo para aprobar. Quien controla el PDF puede degradar un `fail` (IBAN distinto) a `warn` corrompiendo el QR (p. ej. un carácter bidi). No hay riesgo que lo diga | Añadir riesgo (R13) y decidir con Vidal si un `SPC` con cabecera válida pero cuerpo inválido es `fail` (D3) |
| N7 | Menor | La spec remite a «T9» para ADR-0005/ADR-0010 (`:196, 209, 261, 263, 332, 338`) y T9 es RLS; la documentación es T13 | Cambiar por T13 |
| N8 | Menor | Sin CA: REQ-011-17, 18, 22, 34, 35, 40 | Un CA por requisito (los de 34/35 ya están en T8 como tests) |
| N9 | Menor | §12 (`:339`) cita una «nota de `qrcode`» inexistente en el estudio | Quitarla o escribirla |
| N10 | Menor | REQ-043 no incluye `stored_invalid` (REQ-026) | Añadir la fila (7 estados) |
| N11 | Menor | §8 atribuye a constitución §3.5 / ADR-0012 §2 «lo no aditivo» | Citar «borrar o modificar de forma destructiva» y dejar la decisión a Vidal |
| N12 | Medio | T10 (Preview) no dice con qué Supabase y variables corre ni que solo usa documentos sintéticos; la constitución §3 avisa de que la base es compartida con apps de clientes en producción (`docs/constitution.md:16`) | En T10: solo PDFs sintéticos, entorno desechable o un arnés que invoque el lector sin escribir en Supabase; permiso expreso de Vidal para desplegar y para `vercel inspect` (T2) |
| N13 | Medio | Ámbitos fuera de `AGENTS.md`: `scripts/` y `package.json`/lock en T3 (`qa`) y T6 (`api`); `next.config.ts` (`api`); `lib/review/corrections.ts` (ningún ámbito) en T7; la Server Action en `app/(app)/**` asignada a `api` (ese ámbito es `ui`); `messages/*.json` (no figura); `docs/qa/` en T2, T10, T11 (no figura); los tests de T4–T8 los escriben `validation`/`api`/`ui` y `tests/**` es de `qa` | Reasignar o anotar en el plan cada excepción para que Vidal las acepte (el plan solo señala `scripts/`) |
| N14 | Menor | T12 «independiente final» la hace `security`, que antes revisó T2, T6, T10 y T11: revisa sus propias revisiones (no su implementación) | Rotularlo así, o repartir T12 con `qa` |
| N15 | Menor | REQ-039: el CA «cada opción existe» no es ejecutable; JPX/JBIG2 (`wasmUrl`) sin comprobar | CA de comportamiento; fixture JPX/JBIG2 ⇒ `unsupported_image` |

Nit nDSG (Proposed): guardar `reference` solo para el futuro pain.001 (D5, `:279`) es minimización dudosa; es decisión de Vidal, no un fallo. `creditor_name` puede ser una persona física: mismo régimen que `supplier_name`, ya reconocido.

## 4. Plan y tareas

**Matriz REQ → tarea (Verified por lectura de `tasks.md`):**
| REQ | Tarea(s) | | REQ | Tarea(s) |
|---|---|---|---|---|
| 01 | T7 | | 23 | T1, T5 |
| 02 | T3, T6 | | 24, 25 | T5 |
| 03 | T3, T6, T10 | | 26 | T7 |
| 04 | T6 | | 27, 28 | T5 (+T13 enmienda ADR) |
| 05–12 | T1, T4 | | 29 | T7 (acción), T8 (botón), T12 |
| 13–16 | T3, T6 | | 30 | T7 |
| 17, 18 | T3, T4 (T12: 18) | | 31 | T9, T13, T12 |
| 19–22 | T5 | | 32 | T9 |
| 33–35 | T8 | | 36–38 | T7 |
| 39, 40 | T6 (39 también T12) | | 41, 43 | T5 (41 también T6) |
| 42 | T4 | | | |

- **Sin huérfanos:** los REQ-011-01 a 43 aparecen en alguna tarea. Referencias cruzadas erróneas: la spec cita T9 donde debería ser T13 (N7).
- **≤ 10 tareas por fase:** Fase 1 = 8 (T1–T8), Fase 2 = 5 (T9–T13). Cumple. 13 en total, repartidas en dos fases.
- **Test que falla primero:** presente en T3–T9, T11, T12. «No aplica» en T1, T2, T10, T13 (documentales o de medición): razonable. T6 mide pico de memoria dentro de vitest: poco fiable; mejor un arnés aparte (con N2/N3).
- **Revisor ≠ implementador:** cumple en las 13. Salvedad N14.
- **Permisos de Vidal:** T1 (guía SIX), T2 (`vercel inspect`, solo lectura), T10 (Preview) están marcadas como que requieren su permiso; ninguna se ejecuta sin él. Falta precisar el entorno (N12). Ningún paso despliega, publica ni aplica migraciones.
- **Agentes:** ver N13. T2 y T10 en `devops` solo con orden de Vidal (consistente con `AGENTS.md`).

## 5. Seguridad y nDSG
- **Payload malicioso:** cubierto (REQ-005/006/007/008/018): tope de bytes y de líneas antes de analizar, controles C0/C1, bidi y ancho cero rechazados, texto escapado, sin HTML ni SQL. Salvo N6 (degradar `fail` a `warn`).
- **Referencia de pago en `qr_bill`:** vive en `documents.extracted` (RLS forzada, sin escritura de cliente) y la purga de 90 días la borra (Verified); no se copia a `validation`, `audit_log`, logs, `supplier_last_iban` ni CSV (REQ-011-25/31). ADR-0005 aún no la menciona (T13).
- **Logs:** REQ-011-31 exige solo `{ executionId, code }` y `verbosity: 0`. Verified que `extraction.ts` ya usa ese patrón (`log(..., code)`).
- **DoS:** **no cerrado** (N1–N3).

## 6. Verified vs Unknown
- **Verified/Reproduced por mí:** R1–R5; `isEvalSupported` = 0; opciones de `getDocument` que existen; `qr_bill` no puede ser escrito por clientes; `reviewed` no contiene claves meta; la purga lo borra; la 010 y la 011 fijan v2 con reglas distintas; 10 fixtures actuales en `tests/eval/fixtures`; matriz REQ→tarea; referencias T9/T13 equivocadas; REQ sin CA.
- **Unknown (no verificable aquí):** tiempo, memoria y `maxDuration` en Vercel Hobby; `worker_threads` en Vercel; todo lo normativo de SIX (el proxy bloquea `www.six-group.com`), incluida la vigencia de la dirección `K`; QR de generadores reales (JPEG, JBIG2, girados, vectoriales); comportamiento de `ImageMask`/inline y de JPX/JBIG2 bajo `maxImageSize`; si jsQR falla con QR reales bien formados.

## 7. Cambios pedidos antes de aprobar
1. N1, N2, N3 (bloqueantes): rehacer REQ-003, REQ-013 (CA), D10 y §6.1 con mecanismos y cifras medidas.
2. N4: coordinar la versión del esquema con la spec 010 y reflejarlo en 011 (y en 010 si procede).
3. N5, N6: definir `vector_suspected` y asumir o decidir el riesgo de degradación a `warn`.
4. N7–N15: ajustes menores y de plan.
Tras corregir, repetir esta revisión solo sobre REQ-003, 013, 019, 041/043, D10 y las tareas T3, T5, T6, T10.

---
© 2026 VIDAL ECOSYSTEM.
