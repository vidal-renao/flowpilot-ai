# QA de especificación · Spec 013 · Estudio de OCR local con Tesseract

- **Revisión:** independiente (`qa` + `security`); el autor de la spec fue `architect`. Fecha: 2026-12-18. Rama: `docs/fase-a-specs-010-013` (sin cambios de código ni de la spec).
- **Documento revisado:** `specs/013-estudio-ocr-tesseract/spec.md` (224 líneas). Contrastada con constitución, `AGENTS.md`, `MEMORY.md`, specs 004–006, 010 y 011 (ya existen como borradores), ADR-0009, `lib/ai/providers/local.ts`, `tests/eval/`, `next.config.ts`, `vercel.json`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts` y `.github/workflows/ci.yml`.

## Veredicto: **Apto con cambios**
Respeta «solo estudio» y no autoriza OCR en producción (REQ-013-01/03/20). Hay **0 bloqueantes**, pero **4 hallazgos Mayores** (aislamiento en CI, canalización OCR→campos sin definir, criterios con muestra minúscula y límites de Vercel sin fijar) que deben corregirse antes del plan.

## 1. Citas `archivo:línea`
| Cita | Resultado |
|---|---|
| `local.ts:19-27` (etiqueta 0,95; patrón 0,9; posición 0,6; derivado 0,6) | **Verificada** (bloque `CONFIDENCE`, líneas 19-30) |
| `tests/eval/evaluate.ts:7` (`DANGEROUS_CONFIDENCE` = 0,9) | **Verificada** |
| `next.config.ts` (`serverExternalPackages`, `outputFileTracingIncludes`), `vercel.json` (`fra1`) | **Verificadas** |
| `AI_MIN_CONFIDENCE` = 0,8 en ADR-0009 §4 | **Verificada** (ADR-0009 punto 4) |
| `worker/index.ts`, `docker/worker.Dockerfile`, `compose.remote.yml` (128m, 0,25 CPU) | No re-comprobadas línea a línea; `worker/package.json` existe con lock propio (precedente válido para REQ-013-02) |
| «A fecha de hoy [010/011] no existen en la rama» (cabecera, l. 6) | **Fallida / obsoleta**: `specs/010-*/spec.md` y `specs/011-*/spec.md` (+ `estudio-tecnico.md`) ya existen. |
| Tamaños tesseract.js y tesseract.js-core | Ver §4 |

## 2. Hallazgos

### Mayores
**M1 · El aislamiento `scripts/ocr-study/` contaminaría CI tal como está.** *Evidencia:* `tsconfig.json` incluye `**/*.ts` y `**/*.mts` y solo excluye `node_modules` y `supabase/functions`; `eslint.config.mjs` solo ignora `.next/out/build`; `npm run typecheck` = `next typegen && tsc --noEmit`; CI hace `npm ci` + lint + typecheck + test + build. Un `scripts/ocr-study/*.ts` que importe `tesseract.js`/`@napi-rs/canvas` (no instalados en la raíz) **rompe `typecheck`** y probablemente `lint`. La spec lo deja a «decisión del plan» (REQ-013-02) y a la vez dice que `tsconfig` no cambia (REQ-013-01 lo omite de su lista de ficheros permitidos; sí lista «línea de scripts de `package.json`» pero no `tsconfig.json` ni `eslint.config.mjs`). Además, `vitest.config.ts` solo incluye `tests/**/*.test.ts`: las pruebas unitarias del generador (§Validación) dentro de `scripts/ocr-study/` **nunca se ejecutan en CI**, y si se ponen en `tests/` importarán dependencias no instaladas y romperán `npm test`. *Cambio:* decidir ya en la spec: añadir `scripts/ocr-study` al `exclude` de `tsconfig` y a `globalIgnores` de ESLint (ampliar la lista de ficheros permitidos de REQ-013-01 a `tsconfig.json` y `eslint.config.mjs`), y fijar que las pruebas del estudio se ejecutan con su propio `npm test` aislado (no en el CI raíz) o con un job de CI propio. CA nuevo: «`npm ci && npm run lint && npm run typecheck && npm test && npm run build` pasan en la raíz con el directorio presente».

**M2 · Falta definir cómo el texto OCR llega a campos (qué se evalúa realmente).** *Evidencia:* REQ-013-10 reutiliza `evaluate.ts`, que compara una `InvoiceExtraction`; hoy esa extracción sale de `localProvider` sobre `pdfTextLines`, que usa posiciones `transform` de pdf.js (`pdf-text.ts`). Tesseract devuelve palabras con bbox y confianza, no ítems pdf.js. La spec no dice si se **reutilizan las reglas de `local.ts`** alimentándolas con líneas sintetizadas desde el OCR (¿cómo se reconstruyen líneas/orden?), ni quién escribe ese adaptador (sería código de producción disfrazado de estudio, y «no es código de producción» choca con importar `lib/ai/providers/local.ts`). Sin esto U1–U4 miden «OCR + un adaptador no definido», no OCR. *Cambio:* añadir REQ explícito: el estudio importa `local.ts` en solo lectura mediante un adaptador `ocr-lines → líneas` vivo en `scripts/ocr-study/`, con sus reglas de reconstrucción documentadas, y el informe separa error de OCR (texto) de error de extracción (reglas).

**M3 · U1–U4 sin potencia estadística y manipulables por diseño.** *Evidencia:* el conjunto son ~10 PDF base + 2 italianos = ~12 documentos (REQ-013-05/06); «150 imágenes» son variantes de esos mismos 12 textos, no muestras independientes. «CHE ≥ 95 %» con ~12 documentos equivale a 12/12 (11/12 = 91,7 %); «0 errores silenciosos» (U1) sobre 12 textos no demuestra fiabilidad (con 0 fallos en n=12 el límite superior al 95 % es ≈ 22 %). Los umbrales se fijan sobre el mismo conjunto en que se miden y no hay conjunto de validación apartado; el generador usa fuentes limpias del mismo build, lo que favorece el sí. U4 («recuperación mínima ≥ 70 % de los campos clave») no define «campos clave». U2 no define denominador. El p95 de tiempos con «≥ 30 páginas por celda» repite las mismas 12 páginas (R10 lo asume, pero p95 sobre repeticiones solo mide ruido de CPU, no variación de contenido). *Cambio:* (a) fijar tamaño mínimo (p. ej. ≥ 30 documentos base, o ampliar con variación de datos: números, proveedores, fuentes), (b) informar intervalo de confianza (Wilson / «regla de tres») junto a cada U y exigir que el *límite superior* de U1 sea aceptable, o rebajar U1 a «0 observados, declarado como evidencia débil» y exigir revisión de Vidal, (c) listar los campos clave de U4 (CHE, IBAN, total, fecha de emisión, número), (d) congelar umbrales antes de ver cifras (commit de la spec aprobada) y reservar un subconjunto ciego, (e) usar ≥ 3 fuentes tipográficas distintas.

**M4 · Límites de Vercel (U5–U7) siguen sin contrastar; riesgo de umbrales «a ojo».** *Evidencia:* la spec los marca Unknown (l. 31, R1). Contraste hecho en esta revisión con `search_vercel_documentation`: la documentación (`vercel.com/docs/functions/limitations`) confirma **250 MB descomprimido por función** (mensaje de error de build literal). **No** he podido confirmar de la misma fuente el límite de memoria de 1024 MB ni el timeout por defecto/máximo en Hobby (solo la forma de consultarlos: `vercel inspect <url> --json` → `timeout`/`memorySize`; con Fluid compute la memoria se fija en el panel). *Estado:* 250 MB = **Verified**; 1024 MB y timeout = **Unknown**. *Cambio:* actualizar el cuadro de «Contexto verificado» (250 MB Verified con la fuente), dejar 1024 MB y timeout Unknown, y que el plan los verifique en el panel/`vercel inspect` con permiso de Vidal; U5/U6 deben expresarse como fracción del valor verificado, no como cifras absolutas hasta entonces. Nota: el tamaño traced en Vercel también incluye `pdfjs-dist` (38 MB, spec 011) ya presente; U7 mide «añadido»: correcto, pero debe medirse con `next build` real en rama aislada, no con suma de `du` (el trazado nft incluye/excluye distinto).

### Menores
**m1 · Incoherencia con Spec 011 sobre la rasterización.** Spec 013 evalúa como «misma vía que producción» pdfjs + canvas (REQ-013-05) y trata la imagen incrustada como alternativa (REQ-013-13); Spec 011 + su `estudio-tecnico.md` recomiendan A1 (imagen embebida, **sin canvas**, 74 ms medidos) y relegan canvas a A2 (35 MB, Unknown en Vercel). D7 de 013 dice «no se mezcla» pero la «Pendiente: misma conclusión sobre canvas» queda abierta. *Cambio:* invertir el orden: la vía base del estudio es la imagen embebida (consistente con 011), canvas es la comparación; actualizar «Relacionada» (l. 6, 160) porque 010 y 011 existen. Consistente con 010: 013 solo cita IVA mixto como caso opcional (REQ-010-01 `vat_breakdown`, `SCHEMA_VERSION` 2); añadir que, si hay go, el mapeo OCR deberá cubrir `schema_version` 2.

**m2 · Aislamiento de CI y de «npm ci» incompleto.** Además de M1: REQ-013-02 CA dice «`npm ci` en la raíz no instala Tesseract» (cierto si el `package.json` aislado no está en `workspaces`; el raíz no tiene `workspaces`, verificado con `grep`). Falta añadir que el job `worker-image` de CI (`docker build -f docker/worker.Dockerfile .`) no copia `scripts/` (contexto de build: raíz) → revisar `.dockerignore`/`COPY` para que `scripts/ocr-study/node_modules` no entre al contexto.

**m3 · Coherencia con `AGENTS.md`.** La spec indica quién redacta (`architect`) y revisa (`qa`/`security`) pero no quién implementa el script: `architect` «no puede escribir código de producción» y `qa` solo `tests/**`; un script de estudio no cae en ningún ámbito (`scripts/` no está asignado). *Cambio:* nombrar implementador (p. ej. `ai` con revisión de `qa`; o ampliar ámbito explícitamente) y registrar que `scripts/ocr-study/` es código de estudio, no de producción. `security` ya aparece como revisor, pero también «aprobar sus propios cambios» está vetado: sin conflicto aquí.

**m4 · Confianza 0,79 y revisión (constitución §4, specs 004/005).** Coherente: §4.1/4.2 exigen validación determinista y revisión de lo dudoso; spec 005 D3 prohíbe aprobación automática en fase 1 y spec 004 REQ-B4-04 calcula `auto_approvable` solo sin `fail`/`warn`. Pero (a) el CA «0 campos *peligrosos*… por construcción» de REQ-013-15 es **tautológico** (con tope 0,79 nunca hay peligrosos): no es evidencia de nada, debe retirarse como CA de calidad y dejar solo la medición real de U1; (b) el fórmula `min(0,79, conf/100×0,85)` es una «Propuesta» y colisiona con «`ocr_applied` exige migración» sin decir si un documento OCR con campos con 0,79 sale como «Listo para aprobar» si ninguna regla falla: queda **Unknown** cómo `auto_approvable`/UI tratan campos dudosos, y REQ-013-16 afirma «aviso propio» sin base en la spec 005. *Cambio:* aclarar en el ADR/spec qué hace hoy `doubtfulFields` con la bandeja, o declarar «Unknown, a verificar en el plan».

**m5 · Criterios medibles pero con huecos.** U2 y U4 sin denominador (ver M3); U5 «≤ 50 % del timeout verificado*» mezcla dos criterios; U6 emulación `docker run --memory` no reproduce la memoria de Vercel (Fluid compute) → declararlo limitación; U8 «3 ejecuciones seguidas» es débil (determinista); regla 5 de decisión («lo decide Vidal») es sana. REQ-013-09 (`unshare -n`) requiere privilegios: indicar alternativa (contenedor `--network none`); CA de «los aciertos no varían» es cierto solo con mismas versiones de modelo y WASM variante (SIMD vs. no-SIMD puede cambiar texto: **Unknown**, medir).

**m6 · EARS e IDs.** IDs únicos y consecutivos (REQ-013-01…21). Varios REQ no son EARS puros (REQ-013-01 «estudio SHALL ser de solo lectura» es una restricción; REQ-013-05/10/12 son listas). Aceptable para una spec de estudio; REQ-013-04 y 018 usan «nunca» ambiguo respecto a «tests/eval/fixtures/ o scripts/ocr-study/fixtures/». Los CA de REQ-013-04 («aborta si encuentra un PDF fuera de…») no definen qué se escanea.

**m7 · Riesgos omitidos.** (1) **Cadena de suministro**: `tesseract.js` tiene script `postinstall` de `opencollective-postinstall` (dependencia verificada con `npm view`) → ejecutarlo con `--ignore-scripts` en el estudio; añadir a seguridad. (2) Fuga de texto en errores de Tesseract.js/Node (stack traces con rutas) — REQ-013-18 solo prueba stdout/stderr con marcadores; ampliar a ficheros de métricas/JSON crudos. (3) Reproducibilidad: `tesseract.js-core` 7.0.0 no es la etiqueta `latest` de npm (`latest` = 6.1.2; versions incluyen 7.0.0); **fijar versión exacta** también del núcleo y comprobar integridad de los traineddata con hash. (4) Estudio sin Italia real (D8) ya declarado. (5) Coste de tiempo del PC apagado en B: ya tratado (R6).

### nDSG
- **Persistencia de imágenes:** REQ-013-07/18 correctos (temporal, borrado también en error, solo hash y métricas). Añadir: no guardar el texto OCR bruto en los JSON de métricas ni en `docs/qa/` (hoy REQ-013-12 archiva «datos crudos»; puede incluir texto reconocido de facturas sintéticas → permitido solo por ser sintético; si algún día se usan reales, prohibido).
- **Descarga de traineddata desde CDN:** bien cubierta por REQ-013-09 (medición offline con `langPath/corePath/workerPath`); en una implementación futura en Vercel, los `traineddata` deben empaquetarse (sumar a U7) y **nunca** descargarse en caliente (una descarga desde `tessdata.projectnaptha.com`/jsDelivr en ejecución sería una conexión saliente a un tercero y filtraría IP/uso; el ADR debe prohibirlo). Verificado en esta revisión: ese host no es accesible desde el sandbox (403 del proxy), lo que además impidió reproducir los tamaños de `traineddata`.
- **Retención 90 días (ADR-0005)** correcta como herencia futura.
- **Constitución §1.3 / D5 (no probar en Vercel real):** coherente; contradice un poco U5–U7, que dependen de Vercel: la spec lo reconoce (REQ-013-12, «Pending»).

## 3. Criterios U1–U8 · resumen
| U | ¿Medible? | ¿Manipulable? | Comentario |
|---|---|---|---|
| U1 | Sí | **Sí** (n pequeño, mismo conjunto de calibración) | Exige intervalo de confianza (M3) |
| U2 | Parcial | Sí | Falta denominador |
| U3 | Sí | Sí | Granularidad: 95 % = 100 % con ~12 docs |
| U4 | **No** | — | «campos clave» sin definir |
| U5 | Parcial | Bajo | Depende de timeout Unknown (M4) |
| U6 | Parcial | Bajo | 1024 MB Unknown; emulación imperfecta |
| U7 | Sí | Bajo | Medir con `next build`, no con `du` |
| U8 | Sí | Bajo | «3 ejecuciones» débil, aceptable |

## 4. Verificación de cifras «Verified» (scratchpad `/tmp/claude-0/s/847178001754/scratchpad/v013`, fuera del repo)
| Cifra de la spec | Resultado |
|---|---|
| `tesseract.js` 7.0.0 = 1,7 MB (1684 KB) | **Reproducida** (`npm i tesseract.js@7.0.0`; `du -sk` = 1684) |
| `tesseract.js-core` 7.0.0 = 44,2 MB (44248 KB); cada `.wasm` 2,9–3,5 MB | **Reproducida** (44248 KB; `.wasm`: 2 855 361 … 3 456 075 bytes) |
| `tesseract.js` 7.0.0 depende de `tesseract.js-core` ^7.0.0 | **Reproducida** (`npm view tesseract.js@7.0.0 dependencies`); nota: `latest` del núcleo en npm = 6.1.2, 7.0.0 existe |
| Traineddata `best_int` 6,65 MB / defecto 31,3 MB | **No reproducida**: `tessdata.projectnaptha.com` bloqueado por el proxy del sandbox → **Unknown** para esta revisión |
| `@napi-rs/canvas` 35 MB binario | No reproducida directamente; coincide con `estudio-tecnico.md` de 011 (35 MB, S1). `npm view` confirma versión 1.2.1, licencia MIT |
| Tiempos/RSS de la factura sintética (148/274/712 ms, 245 MB…) | No reproducibles aquí (requieren traineddata); la spec ya los declara «1 muestra» y no evidencia |
| Licencias | `tesseract.js` y `tesseract.js-core`: Apache-2.0; `@tesseract.js-data/deu`: MIT; `@napi-rs/canvas`: MIT (`npm view`) → pueden retirar «Pending» parcial de R8 (traineddata de Tesseract original: licencia Apache-2.0, **Unknown** aquí) |

## 5. Verified vs Unknown
- **Verified:** citas `local.ts:19-27`, `evaluate.ts:7`; tsconfig/ESLint/vitest/CI no excluyen `scripts/`; 250 MB descomprimidos en Vercel (documentación); tamaños de `tesseract.js` y núcleo; dependencias y licencias de npm.
- **Unknown:** memoria 1024 MB y timeout de Hobby (no confirmados en documentación); tamaños de traineddata; si SIMD/no-SIMD cambia resultados; comportamiento de `auto_approvable` con campos de confianza 0,79; viabilidad real de canvas/WASM en el runtime de Vercel.

## 6. Cambios exigidos antes del plan (resumen)
1. M1: decidir exclusiones de `tsconfig`/ESLint y ejecución aislada de las pruebas; ampliar REQ-013-01.
2. M2: REQ para el adaptador OCR→líneas y separación error OCR/extracción.
3. M3: tamaño de muestra, intervalos de confianza, campos clave, congelación de umbrales.
4. M4: marcar 250 MB Verified con fuente; 1024 MB/timeout Unknown hasta `vercel inspect`.
5. Menores m1–m7: alinear con 010/011 (imagen embebida como vía base), nombrar implementador, retirar CA tautológico, `--ignore-scripts`, fijar versión del núcleo.

---
© 2026 VIDAL ECOSYSTEM.
