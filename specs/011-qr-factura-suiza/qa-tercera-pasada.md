# QA tercera pasada · Spec 011 · QR-factura suiza

- **Revisor:** tercer revisor independiente (roles `qa` + `security`). No redactó la spec ni hizo las revisiones anteriores. **Fecha:** 2026-12-18. **Rama:** `docs/fase-a-specs-010-013` (sin cambio de rama, sin commit; solo este informe).
- **Alcance:** `git diff 6bc8eb7 81d1da4 -- specs/011-qr-factura-suiza/`; lectura de `qa-cierres.md`, `spec.md` completa, `plan.md`, `tasks.md`, `estudio-tecnico.md`, el diff de la spec 010 (coordinación) y `lib/validation/schema.ts`, `lib/server/extraction.ts`.
- **Etiquetas:** Verified (comando ejecutado por mí) · Unknown · Proposed.
- **Reproducciones (fuera del repo):** `/tmp/claude-0/s/847178001754/scratchpad/qa011c/` (`t1.mjs`, `t2.mjs`, `t3.mjs`, `t4.mjs`, `t5.mjs`, `mkvec.mjs`, `runvec.mjs`, `pre.mjs`, `vec2.mjs`, `vec3.mjs`); `pdfjs-dist@6.5.438`, `pdf-lib`, `jsqr`, `qrcode`; Node 22.23.5, Linux x64, 4 núcleos.

## Veredicto: **Apto con cambios**

La spec mejora mucho: los fixtures, el aislamiento de intentos, la tabla 7×6, los REQ-044/045 y la coordinación con la 010 están bien planteados. **Pero el cierre de N1 (el «hueco» `save, transform, restore`) es evadible y REQ-011-03.3 sigue sin cumplir su propósito**: un PDF cuyo único contenido es un QR-imagen de 5000×5000 da `absent` si la imagen no va envuelta en `q cm … Q` pelado (Verified, tabla 1). Además, el contador de `vector_suspected` (REQ-011-45) no cuenta lo que dice que cuenta (Verified, tabla 3). Las dos correcciones son pequeñas y comparten solución (un prefiltro barato antes de pdf.js, Verified en §3). Lo demás (N2, N4, tabla 7×6, matriz REQ→tarea, nDSG) está cerrado o honestamente abierto.

## 1. N-x → estado real

| N | Cierre declarado (spec §12) | Estado real | Evidencia |
|---|---|---|---|
| N1 · imagen omitida invisible | «Cerrado» (hueco, REQ-011-03.2–3) | **Abierto (bloqueante)**: el hueco funciona solo si `save, transform, restore` son consecutivos | Tabla 1 (`node t1.mjs`, `node t2.mjs`) |
| N2 · coste de jsQR | «Cerrado» (reescalado y cifras) | **Cerrado con una advertencia** (reescalar rompe un caso legítimo, y entonces da `absent`) | Tabla 2 (`t3.mjs`, `t4.mjs`, `t5.mjs`) |
| N3 · `getOperatorList` sin tope | «Cerrado a medias» | **Abierto, y el texto es honesto**, pero existe un prefiltro barato que la spec no considera | Tabla 3 (`mkvec.mjs`, `runvec.mjs`, `pre.mjs`) |
| N4 · conflicto con la spec 010 | «Señalado, no resuelto» (D13) | **Coherente** en 011 y en 010; falta una limpieza en 010 | §4 |
| N5 · `vector_suspected` | «Cerrado» (REQ-011-45) | **Cerrado en el texto, defectuoso en el mecanismo** (hallazgo T-2) | `spec.md:169`; `vec2.mjs` |
| N6 · degradación `fail`→`warn` | R13 y D12 | **Cerrado como riesgo y decisión** (D12 Proposed, alternativa descrita) | `spec.md:317, 352` |
| N7 · T9→T13 | Cerrado | **Verified**: `grep` solo muestra T13 en REQ-028/031 y §7 | `spec.md:222, 235, 290, 292` |
| N8 · CA que faltan | Cerrado | **Verified**: los 45 REQ tienen CA (17, 18, 22, 34, 35, 40 incluidos) | `spec.md:153-157, 201-202, 248-252, 268-269` |
| N10 · `stored_invalid` | Cerrado (7×6) | **Verified**, ver §5 | `spec.md:187-188` |
| N11 · cita de §3.5 | Cerrado | **Verified** | `spec.md:299` |
| N12 · T10 y Supabase | Cerrado | **Verified**: solo PDFs sintéticos, sin escribir en el Supabase compartido, permiso de Vidal | `tasks.md` T10, `plan.md` «Permisos» 2 |
| N13 · ámbitos | Señalado, no decidido | **Verified** (tabla en `plan.md`); Vidal decide | `plan.md` «Ámbitos» |
| N14 · T12 | Cerrado | **Verified**: T12 revisa T3, T4, T5, T7, T8, T9, T13 y dice que no revisa lo suyo | `tasks.md` T12 |
| N15 · REQ-039 | Cerrado (CA de comportamiento) | **Verified** en texto (`spec.md:266`) | — |

## 2. Hallazgos nuevos

| # | Sev. | Hallazgo | Cambio concreto |
|---|---|---|---|
| **T-1** | **Bloqueante** | N1 sigue evadible: el hueco solo aparece con `q cm /I Do Q` pelado; con `gs`, color de relleno, 2.º `cm`, `clip`, o sin `q`, la imagen > 4 Mpx desaparece **sin dejar rastro** y el estado es `absent`. Además `q q cm Do Q Q` da un hueco (bien) y `q cm Q` vacío da un falso hueco | Sustituir REQ-011-03.3 por un **prefiltro previo a pdf.js** que lea `Width`/`Height` de todos los XObject de imagen (`pdf-lib`, MIT, JS puro; Verified en §3) y marque `unreadable/limit` si alguno supera 4 Mpx, se pinte o no. Dejar el hueco, si se quiere, solo como refuerzo (con su falso positivo medido). Añadir al CA de REQ-003 los fixtures `bare`, `gs`, `fill`, `two_cm`, `clip` (se generan con `t2.mjs`) |
| **T-2** | **Mayor** | REQ-011-45 cuenta operadores `constructPath`, pero pdf.js agrupa todos los `re`/subtrazados con un solo `f` en **un** `constructPath` con un `Float32Array` de datos (19 500 valores para 1 500 módulos). Solo el caso «un `f` por módulo» llega a 500; un QR dibujado por lotes o con un trazado único (lo habitual en generadores SVG→PDF) da **1** y pasa como `absent` | Contar el **tamaño de los datos de ruta** (`args[1]` sumado; ≈ 13 valores por módulo en este fixture) por página, no el número de operadores. Añadir al CA un fixture «batched» y uno «svgpath» (`vec2.mjs`) |
| T-3 | Medio | REQ-011-44.2: el lector se salta todo intento ≥ 2, **incluso cuando el intento 1 falló antes de llegar al lector** (`extraction.ts` ejecuta el proveedor antes, `:84-97`; si falla, devuelve `error` y la cola reintenta). Con un proveedor externo con fallos transitorios, el documento pierde la lectura del QR para siempre | Documentarlo en el coste aceptado (hoy solo menciona «fallo ajeno al lector» sin cuantificar). Mitigar sin migración: correr el lector **antes** del proveedor en el intento 1 y guardar `qr_bill` junto al borrador solo al final (pierde el resultado igual); o aceptar el riesgo con `local` (sin red). Decisión de Vidal; no bloquea |
| T-4 | Medio | Reescalar a ≤ 1 Mpx rompe una lectura legítima: QR de 3 px/módulo en 2000×2000 (reducción 1/2, 1,5 px/módulo) **no se lee**; el mismo QR sin reescalar sí. Como no hay cabeceras, el resultado es `absent`, un nuevo camino a `absent` por el propio mitigador | Si una candidata reescalada no decodifica, no pasar a `absent`: marcar `unreadable/not_decoded` solo cuando hubo reescalado y la imagen es cuadrada con ≥ 100 px (más avisos en fotos cuadradas >1 Mpx; medir en T6/T10). O reescalar por factores enteros con alineación a rejilla (Unknown, no probado) |
| T-5 | Menor | Los PDFs de `tests/eval/fixtures` son 10 documentos generados a mano (14–30 operadores, 0 `constructPath`): «0 huecos» y «los 10 PDFs no producen huecos» (CA de REQ-003) no dicen nada sobre PDFs de Word, LibreOffice o bancos | Añadir un CA/medida en T10 con 3–5 PDFs reales anonimizados aportados por Vidal (o aceptar que R11 sigue Unknown). Hoy R11 ya es Unknown: coherente |
| T-6 | Menor | `spec.md:187-188` y las reglas `qr_*` valen `ok` cuando el estado no es `read` (`invalid`, `unreadable`): en pantalla, «IBAN del QR coincide: ok» junto a un QR ilegible es engañoso. El esquema solo admite `ok/warn/fail` (`lib/validation/schema.ts:34`) | En REQ-033, mostrar solo las reglas distintas de `ok` (ya dice así) y añadir un CA: no se renderiza ninguna regla `qr_*` en `ok` como «comprobada» si `qr_payload ≠ ok/read` |
| T-7 | Menor | `plan.md:32` dice «36 combinaciones» y `plan.md:10, 36` «v1 y v2»; la spec dice 42 y todas las versiones (v1, v2, v3) | Corregir a 42 y «todas las versiones» |
| T-8 | Menor | La spec 010 (`spec.md:262, 320` y `plan.md:61`) sigue describiendo la spec 011 como «v2 con 17 reglas», que ya no es cierto | Reescribir esa fila de 010 como «011: v3 con 19 (propuesta, D13)» al cerrar D13 |
| T-9 | Menor | T6 «Test primero» sigue anclado al hueco (`tasks.md` T6) | Actualizar al prefiltro de T-1 |

## 3. Reproducciones (Verified)

**Tabla 1 · N1 (`node t1.mjs`, `node t2.mjs`, `maxImageSize: 4_000_000`)**
| Caso | Resultado del patrón `save,transform,restore` |
|---|---|
| Imagen 5000×5000 con `q cm /I Do Q` | Hueco (detectable) |
| Mismo, no cuadrada (3000×2900) | Hueco |
| Imagen en `Form` XObject (5000×5000) | Hueco (dentro de `paintFormXObjectBegin`) |
| `ImageMask` 4000×4000 | Hueco |
| Imagen en línea 2100×2100 | Hueco |
| Dos imágenes (una enorme, una QR normal) | Hueco + imagen normal pintada (bien) |
| **Imagen sin `q`: `cm /I Do`** | **Sin hueco**: queda solo `transform` |
| **`q cm /G gs /I Do Q`** | **Sin hueco**: `save,transform,setGState,restore` |
| **`q rg cm /I Do Q`** (color) | **Sin hueco** |
| **`q cm cm /I Do Q`** (2 `cm`) | **Sin hueco** |
| **`q re W n cm /I Do Q`** (clip) | **Sin hueco** |
| `q cm Q` vacío legítimo | **Falso hueco**, también sin `maxImageSize` |
| Imagen 300×300 normal, logo 300×100 | Sin hueco (bien, sin falsos `unreadable`) |

Por tanto: una imagen > 4 Mpx **sí se detecta** en el caso común, pero **no** hay garantía; y el atacante controla la forma del contenido. Camino a `absent` con candidato no examinado: **sí existe**. Páginas > 20: cubiertas por REQ-003.4 (no medido por mí).

**Tabla 2 · N2 (`t3.mjs`, `t4.mjs`, `t5.mjs`)**
| Medición | Resultado |
|---|---|
| Damero 1 px, 1 Mpx (3 ejecuciones) | 2,88 s / 2,55 s / 2,52 s (la spec dice 2,8 s: **reproducida**) |
| Damero 1 px, 2 Mpx | 7,5 s / 7,8 s (spec: 7,3 s: **reproducida**) |
| Ruido 4 Mpx | 10,8 s (spec: 9,2 s; mismo orden). Damero 4 Mpx: 46,6 s (spec: 43,1 s) |
| Dos candidatas de 1 Mpx con presupuesto de 3 s «entre candidatas» | 5,2 s (la segunda empieza porque la primera tardó 2,67 s): el peor caso real es **≈ 3 s + una candidata ≈ 5,8–6 s**, no 3 s. D10 dice «3 s por candidata y 5 s por documento con `terminate()`»; sin worker eso no se cumple |
| QR de 45×45 módulos, 3 px/módulo en 2000×2000, reducido a 1/2 | **No se lee** (T-4); con 2 px/módulo o 4 px/módulo sí; en 3000×3000 con 4 px/módulo reducido a 1/3 sí |

Tope total: **acotado** (≤ 2 Mpx ⇒ ≤ ~6 s en esta máquina) **si** las candidatas se reescalan a ≤ 1 Mpx. Contra el límite de función de Vercel: **Unknown**. La búsqueda en la documentación de Vercel (`search_vercel_documentation`) no devolvió el valor por defecto ni el máximo de Hobby (solo la sintaxis de `maxDuration`); `vercel.json` del repo no fija duración. Por tanto «cabe en el timeout» no está demostrado, es lo que T2/T10 deben medir.

**Tabla 3 · N3 y prefiltro (`mkvec.mjs`, `runvec.mjs`, `pre.mjs`)**
| PDF (rect. `re f` en Flate) | `getOperatorList` | Pico RSS |
|---|---|---|
| 117 KB (50 000 ops) | 0,31 s | 185 MB |
| 231 KB (100 000 ops) | 0,53 s | 233 MB |
| 687 KB (300 000 ops) | 1,46 s | **432 MB** (la spec: 415 MB: **reproducida**; base del proceso 37 MB) |

Prefiltro propuesto: leer los streams del PDF con `pdf-lib` (sin pdf.js), inflar cada uno con `zlib.inflateSync(buf, { maxOutputLength })` y sumar; leer `Width`/`Height` de los XObject de imagen. Resultado: **1–6 ms y 67 MB de RSS** en los 9 PDFs de la prueba; con tope de 1 MB descomprimido marca como «demasiado grande» los de 100 000 y 300 000 ops (el de 50 000 ops pasa y cuesta 185 MB); marca como imagen > 4 Mpx **los cuatro casos evasivos de T-1** (`bare`, `gs`, `a12k`, `a4k`). `ERR_BUFFER_TOO_LARGE` se lanza antes de reservar memoria (Verified con un stream de 50 MB). Límites del prefiltro (Unknown/Proposed): hay que excluir las fuentes (`Length1`); streams con filtros no Flate o en cadena (se tratan como `unreadable/unsupported`); la carga de `pdf-lib` con `ObjStm` hostiles no está medida; el tope de 1 MB hay que calibrarlo con PDFs reales (T10).

Honestidad del texto sobre lo abierto: **correcta** (REQ-003.7, REQ-044, R12, R14, `spec.md:362-382`). El fallo seguro sin reintento: **correcto en diseño** (REQ-044.2, intento 1 solo; Verified que `runExtraction` dispone de `attempt`, `extraction.ts:80-97`). Matiz T-3. El texto dice que `getOperatorList` queda sin acotar sin aislamiento; con el prefiltro del párrafo anterior ya no es cierto del todo y la spec debería usarlo antes de depender de `worker_threads` (Unknown en Hobby).

## 4. N4 · coordinación con la spec 010 (Verified por lectura)
- 011 `REQ-011-19` (`spec.md:190`) y D13 (`:318`): 010 aterriza primero (v2 = 13 reglas), 011 escribe v3 = 19 y lee v1\|v2\|v3 por versión. 010 `REQ-010-11` (`010/spec.md` diff, `:25-26`): v2 con 13 reglas, lector unión v1\|v2, `validationWriteSchema`; la tabla «Diferencias» de 010 propone el mismo orden (v3 con 19). **Coherente en la parte numérica y en el orden propuesto.** Ambas dejan la decisión a Vidal (D13): bien.
- Pero 010 aún describe a 011 como «v2 con 17» (T-8).
- `RULE_CODES` duplicados (`tests/e2e/stub/fixtures.mts:26-27`, `tests/e2e/datos.spec.ts:13`): **asignados**: 011 T5 los lista en «Archivos» y en «Test primero» (`tasks.md` T5); 010 los asigna a su T10. Si 010 va primero, 011 T5 solo añade los 6 códigos. Cualquier orden está cubierto.
- CA numéricos: REQ-011-13 «las mismas reglas anteriores» no fija un número: bien. REQ-011-43 «7 × 6 = 42» no depende de la versión: bien.

## 5. Regresiones y comprobaciones

**Tabla estado × regla (7 × 6 = 42), `spec.md:178-188`:**
| Estado | `qr_payload` | 5 reglas de cruce |
|---|---|---|
| `skipped` | ok | ok |
| `absent` | ok | ok |
| `read` | ok | calculadas (ok / warn / fail según §5.4) |
| `invalid` | warn | ok |
| `unreadable` | warn | ok |
| `stored_invalid` | warn | ok |
| `multiple` | fail | ok |

Completa y sin contradicciones: 42 combinaciones definidas; solo `read` activa los cruces; `qr_creditor_match` nunca `fail`; `qr_reference` no tiene `warn`. **D12 (`invalid/unreadable`→`warn`) frente a N6:** consistente y justificado en el texto (R13: quien controla el PDF puede evadir de todas formas dibujando el QR de modo ilegible o vectorial; `vector_suspected` también da `warn`). El único matiz es T-6 (reglas en `ok` sin haberse comprobado). **Verified** que la tabla de `plan.md` y la de la spec difieren (T-7).

**REQ nuevos 44 y 45:** ambos con CA y con tarea (T6, T7, T10 / T3, T6, T10). REQ-045 tiene el defecto de T-2; su umbral 500 sigue Proposed y se calibra en T10: honesto.

**Matriz REQ → tarea (lectura de `tasks.md`):**
| REQ | Tarea(s) | | REQ | Tarea(s) |
|---|---|---|---|---|
| 01 | T7 | | 24, 25 | T5 |
| 02 | T6 (T3 fixtures) | | 26 | T7 |
| 03 | T3, T6, T10 | | 27, 28 | T5 (+T13 ADR) |
| 04 | T6 | | 29 | T7 (T12) |
| 05–12 | T4 (T1 verifica) | | 30 | T7 |
| 13–16 | T3, T6 | | 31 | T9, T13 (T12) |
| 17, 18 | T3, T4 | | 32 | T9 |
| 19–23 | T5 (23: T1, T5) | | 33–35 | T8 |
| 36–38 | T7 | | 39 | T6, T10 (T12) |
| 40 | T6 | | 41 | T5, T6 |
| 42 | T4 | | 43 | T5 |
| 44 | T6, T7, T10 | | 45 | T3, T6, T10 |

**Sin huérfanos** (REQ-011-01 a 45). **Fase 1 = 8 tareas (T1–T8), Fase 2 = 5 (T9–T13): ≤ 10 por fase.** **Revisor ≠ implementador:** cumple en las 13 (T12 `security` implementa, `qa` revisa; T3 `qa` lo revisa `validation`; T11 `qa` lo revisa `security`; T6, T10, T2 `api`/`devops` los revisa `security`). Salvedad: T6 (la más delicada para DoS) tiene una sola revisión independiente, la de `security`; T12 no la repite, y lo declara. **Permisos de Vidal:** T1 (guía SIX), T2 (`vercel inspect`, solo lectura) y T10 (Preview, PDFs sintéticos, sin escribir en Supabase compartido) los requieren explícitamente; ningún paso despliega, publica ni aplica migraciones: **Verified por lectura**.

**nDSG:** la referencia de pago vive solo en `documents.extracted` (RLS forzada, borrada por la purga de 90 días); no va a `validation`, `audit_log`, logs, `supplier_last_iban` ni CSV (REQ-011-25/31); el deudor no se guarda (REQ-011-12); logs solo `{ executionId, code }` (REQ-011-31). Sin hallazgos nuevos. Decisión D5 (guardar la referencia sin uso hoy) es de Vidal, ya marcada como minimización discutible.

## 6. Verified vs Unknown
- **Verified (comando propio):** T-1 (`node t2.mjs`), T-2 (`node vec2.mjs`, `vec3.mjs`), T-4 (`node t3.mjs`), cifras de jsQR 1 y 2 Mpx (`t4.mjs`, `t5.mjs`), 432 MB con 687 KB (`runvec.mjs`), prefiltro de 1–6 ms (`node pre.mjs ...`), `ERR_BUFFER_TOO_LARGE` antes de reservar, 10 PDFs del repo sin huecos ni `constructPath` (bucle `node -e`), matriz REQ→tarea, tabla 7×6.
- **Unknown:** duración y memoria de función en Vercel Hobby (la documentación consultada no lo dio); `worker_threads` y `resourceLimits` en Hobby; PDFs reales de bancos y ofimática (huecos, `constructPath`, tamaño de streams); fuentes embebidas bajo el tope del prefiltro; `pdf-lib` con `ObjStm` hostil; JPX/JBIG2; normativa SIX.

## 7. Cambios pedidos antes de aprobar
1. **T-1 (bloqueante):** sustituir el hueco por un prefiltro de dimensiones de imagen (y, de paso, de tamaño descomprimido de streams); reescribir REQ-011-03.3, su CA, fixtures `bare/gs/fill/two_cm/clip`, T6 y T-9. Declarar `pdf-lib` en D10/D8 como dependencia de producción (MIT; Vidal confirma).
2. **T-2:** REQ-011-45 con tamaño de datos de ruta; fixtures batched y svgpath.
3. T-3 a T-9: cambios menores indicados arriba.
Tras corregir, revisar solo REQ-011-03, 44, 45, D10, T3, T6.

---
© 2026 VIDAL ECOSYSTEM.
