# Spec 013 · Estudio de OCR local con Tesseract (go/no-go)

- **Estado:** Borrador revisado (3.ª pasada: `qa-especificacion.md`, `qa-cierres.md` y `qa-tercera-pasada.md`, todas «Apto con cambios»), **aprobada por Vidal el 2026-12-19** (spec y plan), con las decisiones D en su recomendación. **Implementar OCR requiere OK aparte**: esta spec solo autoriza *medir y decidir*, nunca integrar. G1 (`vercel inspect`) sigue necesitando su OK expreso.
- **Agente:** `architect`. **Fecha:** 2026-12-18.
- **Viene de:** Spec 006 (dejó el OCR fuera, §4), ADR-0003, ADR-0005, ADR-0009, ADR-0012 (proveedor `local`), ADR-0014 (planes gratuitos, solo datos de prueba), Specs 007 y 008 (worker y plano de automatización), constitución §1.2, §4.1, §4.2, §5.
- **Relacionada:** Spec 011 (`specs/011-qr-factura-suiza/`, con `estudio-tecnico.md`: recomienda leer la imagen **embebida** del PDF sin canvas, opción A1) y Spec 010 (`specs/010-iva-mixto-y-lineas-editables/`: `vat_breakdown`, `SCHEMA_VERSION` 2). Ambas existen ya como borradores; esta spec no las modifica. Los límites de imagen (`maxImageSize`, «PDF bomba», S8 de 011) los fija la Spec 011; esta spec los usa tal cual y no duplica la decisión (REQ-013-13).
- **Entregables del estudio (cuando se ejecute):** `docs/adr/0017-ocr-local-tesseract.md` (estado «Propuesto»; el 0016 está reservado a la elección de servidor, `MEMORY.md`) y el informe con las medidas en `docs/qa/AAAA-MM-DD-estudio-ocr.md`.

## Objetivo
Responder con medidas, no con opiniones: **¿merece la pena un OCR local con Tesseract** (coste cero, sin salida de datos, constitución §5) **para los PDF escaneados** que hoy terminan con diagnóstico `no_text_layer` y revisión humana sin ningún campo (`lib/ai/providers/local.ts`, spec 006)? La spec fija qué se estudia, cómo se mide, con qué umbrales se decide y qué documento cierra el estudio. **«No-go» es un resultado válido** y no cuenta como fracaso.

## Alcance
| Entra | No entra |
|---|---|
| Medir 4 opciones: A) Tesseract.js (WASM) en función de Vercel Hobby; B) Tesseract nativo en contenedor propio (PC de Vidal); C) servidor remoto; D) no hacer OCR | Integrar OCR en `localProvider`, en `/api/steps/extract` o en el worker |
| Conjunto sintético «escaneado» (≥ 60 documentos base: ≥ 30 de desarrollo y ≥ 30 ciegos) generado desde `tests/eval/` y de plantillas nuevas (150/200/300 dpi, ruido, rotación, JPEG) | Facturas reales o de clientes (ADR-0014, `docs/runbooks/privacidad-de-la-demo.md`) |
| Exactitud por campo, error silencioso, tiempo, memoria, tamaño de despliegue, idiomas DE/FR/IT/EN, con intervalos de confianza | Cualquier migración, cambio de dependencias de producción, `next.config.ts` o `vercel.json` |
| Adaptador de estudio texto OCR → líneas, que alimenta las reglas ya existentes de `local.ts` en solo lectura | Convertir ese adaptador en código de producción |
| Propuesta de mapeo de confianza OCR → `invoiceExtraction` (documentada, no codificada en producción) | Desplegar ni probar en Vercel (constitución §1.3) sin OK de Vidal |
| ADR-0017 «Propuesto» e informe en `docs/qa/` | Medir la opción C: queda fuera por coste (constitución §1.2); solo se documenta |
| Anotar la relación con Spec 011 y Spec 010 | Decidir cómo se combinan con el QR o con las líneas |

## Contexto verificado
| Dato | Estado | Evidencia |
|---|---|---|
| El proveedor `local` lee solo la capa de texto con `pdfjs-dist` y marca `diagnostic: "no_text_layer"` si no hay líneas; `extractFromLines(lines)` está exportada | Verified | `lib/ai/providers/local.ts` (`extractFromLines`, `localProvider.extractInvoice`), `lib/ai/types.ts` (`ExtractionDiagnostic`) |
| `pdfjs-dist` 6.5.438 ya necesitó trabajo extra en Vercel (`serverExternalPackages`, `outputFileTracingIncludes`); en 2026-11-20 fallaba su «fake worker» en el runtime serverless | Verified | `next.config.ts`, `MEMORY.md` (2026-11-20, PRs #50–#52) |
| La extracción corre en Vercel (`/api/steps/extract`); el worker solo sondea y llama a n8n, sin servidor HTTP; contenedor del worker: `read_only`, `mem_limit: 128m`, `cpus: 0.25`, Alpine con Node 22 | Verified | `worker/index.ts`, `docker/worker.Dockerfile`, `docker/compose.remote.yml` |
| Umbral de duda `AI_MIN_CONFIDENCE` = 0,8; «peligroso» = valor incorrecto con confianza ≥ 0,9 | Verified | ADR-0009 §4, `tests/eval/evaluate.ts:7` |
| Confianzas del proveedor `local`: etiqueta 0,95; patrón 0,9; posición 0,6; derivado 0,6 | Verified | `lib/ai/providers/local.ts:19-27` |
| `tests/eval/` tiene 10 PDF sintéticos con verdad por campo, `evaluate.ts`, `npm run eval:fixtures` / `eval:extraction`; idiomas DE, EN, FR; **sin caso italiano** | Verified | `tests/eval/README.md`, `tests/eval/fixtures/` |
| `tsconfig.json` incluye `**/*.ts` y `**/*.mts` y solo excluye `node_modules` y `supabase/functions`; `eslint.config.mjs` ignora solo los directorios de build; `vitest.config.ts` incluye solo `tests/**/*.test.ts`; no hay `.dockerignore`, pero `docker/worker.Dockerfile` copia rutas explícitas (`COPY worker/...`), no el contexto entero, por lo que un `.dockerignore` no protege nada y **no se añade** (N10); el estudio importa `local.ts` y `evaluate.ts`, que usan `zod`, `pdfjs-dist` y el alias `@` de la raíz: no es autónomo y necesita un `npm ci` raíz previo | Verified por lectura (QA independiente, 2026-12-18; sin ejecutar `lint`/`vitest`/`build`: Unknown hasta T2) | `tsconfig.json:41-44`, `eslint.config.mjs`, `vitest.config.ts:7`, `docker/worker.Dockerfile`, `tests/eval/evaluate.ts:4`, `local.ts:13-14` |
| **Vercel: 250 MB descomprimidos por función** | **Verified** (documentación de Vercel, `vercel.com/docs/functions/limitations`, mensaje de error de build; comprobado por la revisión QA) | `qa-especificacion.md` M4 |
| **Vercel Hobby: 1024 MB de memoria y timeout** (por defecto y máximo) | **Unknown**: no confirmados en la documentación; con Fluid compute la memoria se fija en el panel. Tarea de verificación en el plan (REQ-013-26); U5 y U6 se expresan como fracción del valor verificado, no como cifras absolutas, hasta entonces | `qa-especificacion.md` M4 |
| Licencias: `tesseract.js` y `tesseract.js-core` Apache-2.0; `@tesseract.js-data/deu` MIT; `@napi-rs/canvas` MIT | Verified (`npm view`, QA independiente) | `qa-especificacion.md` §4 |
| Licencia de los modelos `traineddata` originales de Tesseract | Unknown (se confirma en el plan) | — |

### Datos medidos por el autor en el spike previo (2026-12-18, directorio temporal fuera del repo)
Entorno: sandbox Linux x64, Node v22.23.5, `npm install tesseract.js @napi-rs/canvas @tesseract.js-data/{eng,deu,fra,ita} pdfjs-dist@6.5.438`, `du -sk` y `ls -l` sobre `node_modules`. La revisión independiente reprodujo `tesseract.js` y el núcleo; **no pudo reproducir los traineddata ni los tiempos** (su sandbox bloquea el CDN de modelos), por eso esas filas son «medidas por el autor, sin reproducción independiente».

| Elemento | Medida | Estado |
|---|---|---|
| `tesseract.js` 7.0.0 | 1,7 MB (`du -sk` = 1684 KB); depende de `tesseract.js-core` ^7.0.0 | Verified (reproducido por QA) |
| `tesseract.js-core` 7.0.0 (todas las variantes WASM) | 44,2 MB (44248 KB); cada `.wasm` 2,9–3,5 MB, cada `.wasm.js` 3,9–4,7 MB. Una variante útil ≈ 3–8 MB. Ojo: `latest` en npm del núcleo es 6.1.2, la 7.0.0 existe | Verified (reproducido por QA) |
| `@napi-rs/canvas` binario `linux-x64-gnu` | 35,0 MB (35048 KB); coincide con `estudio-tecnico.md` de la Spec 011 | Verified (dos fuentes) |
| Traineddata `4.0.0_best_int` (gz), vía paquetes npm `@tesseract.js-data/*` | eng 2,95 · deu 1,33 · fra 0,71 · ita 1,66 MB → 6,65 MB los cuatro | Implemented (medido por el autor; sin reproducción independiente) |
| Traineddata `4.0.0` por defecto (gz) | eng 10,9 · deu 7,1 · fra 6,3 · ita 6,9 MB → 31,3 MB los cuatro | Implemented (idem) |
| Tesseract nativo en el sandbox | No instalado (`which tesseract` sin salida); sin medida del camino B | Unknown |
| Una factura limpia (`chf-simple.pdf`) rasterizada con pdfjs + canvas, `deu+eng` `best_int`, 1 muestra: 150 dpi OCR 712 ms, RSS 245 MB · 200 dpi 808 ms, 276 MB · 300 dpi 1376 ms, 376 MB; confianza global 94 | Orden de magnitud | Implemented (1 muestra, sin reproducción independiente; **no es evidencia de go/no-go**) |

**Lectura honesta:** una factura limpia no dice nada sobre escaneos reales. Nada de lo anterior se reutiliza como resultado del estudio ni se midió en Vercel ni con su límite de memoria.

## Opciones a evaluar
| Opción | Qué es | Preguntas que el estudio debe contestar | Riesgo principal |
|---|---|---|---|
| **A · Tesseract.js en Vercel** | WASM dentro de `/api/steps/extract` (o paso nuevo) en Vercel Hobby | ¿Cabe el despliegue (U7)? ¿Memoria y tiempo con el límite de la función? ¿Se obtiene la imagen sin canvas (imagen embebida, como Spec 011 A1) o hay que rasterizar con canvas? ¿Arranque en frío? | Binario de canvas y WASM en serverless; fallo silencioso |
| **B · Tesseract nativo en contenedor** | Contenedor propio junto a n8n/worker, en el PC de Vidal (spec 008) | ¿Es más rápido y preciso que A? ¿Cómo recibe el PDF si la extracción hoy corre en Vercel? ¿Cabe en un contenedor con límites (`mem_limit`, sin root, `read_only`, constitución §6.3)? | Con el PC apagado no hay OCR (los trabajos esperan en la cola, ADR-0001); exige un diseño nuevo del paso de extracción, que no es decisión de esta spec |
| **C · Servidor remoto** | Mismo contenedor en un VPS | Solo documentar | Fuera de alcance: coste y proveedor pendientes (ADR-0016 reservado, constitución §1.2) |
| **D · No hacer OCR** | Mantener `no_text_layer` y revisión humana con diagnóstico | Línea base: ¿qué porcentaje de campos recupera A/B frente a cero? ¿Compensa la complejidad? | Ninguno técnico; coste de trabajo manual del revisor |

## Requisitos

### Alcance y aislamiento
**REQ-013-01.** THE estudio SHALL ser de solo lectura sobre el código de producción: ni `app/`, `lib/`, `supabase/`, `next.config.ts`, `vercel.json` ni las dependencias del `package.json` raíz cambian.
- CA: el diff del PR del estudio solo toca `specs/013-*`, `scripts/ocr-study/`, `docs/adr/0017-*`, `docs/qa/`, `docs/journal/`, `MEMORY.md` y **exactamente cuatro líneas en tres ficheros de la raíz**: un elemento en `exclude` de `tsconfig.json`, un elemento en los ignores de `eslint.config.mjs` y dos líneas de scripts (`study:ocr:setup`, `study:ocr`) en `package.json`. No se añade `.dockerignore` (`docker/worker.Dockerfile` copia rutas explícitas; no protegería nada). *(M1, N10.)*
- CA (N4): la medición del trazado con `next build` real (REQ-013-12) se hace en una **copia desechable** (directorio temporal o `git worktree` fuera de la rama del estudio) que **nunca se empuja**; su diff (una ruta de prueba en `app/` y dependencias en el `package.json` de la copia) queda fuera del PR y el informe lo anota. En la rama del estudio, `app/`, `lib/` y las dependencias raíz siguen intactos.
- CA (N5): quién edita esos tres ficheros de la raíz lo fija D9; sin respuesta de Vidal, T2 no los toca.

**REQ-013-02.** THE dependencias del estudio (`tesseract.js`, `tesseract.js-core`, `@napi-rs/canvas`, traineddata) SHALL vivir en `scripts/ocr-study/package.json` y su lockfile propios (precedente: `worker/package.json`; el `package.json` raíz no tiene `workspaces`, Verified), con **versión exacta** también de `tesseract.js-core` (7.0.0, no la etiqueta `latest` de npm) y verificación por hash de los traineddata. La instalación SHALL usar `npm ci --ignore-scripts` (`tesseract.js` arrastra `opencollective-postinstall`).
- CA: `npm ci` en la raíz no instala Tesseract; la versión del núcleo y los SHA-256 de los modelos constan en el informe. *(m7: cadena de suministro.)*

**REQ-013-03.** IF el resultado es no-go o go condicionado, THEN THE estudio SHALL cerrarse sin tocar producción y dejar el código reproducible aislado.
- CA: el ADR-0017 enlaza el commit del informe y el comando de reproducción. Lo comprueba la tarea T9 (N8: antes huérfano).

**REQ-013-22.** THE directorio `scripts/ocr-study/` SHALL quedar fuera de `tsc`, ESLint y `vitest` de la raíz, y sus propias pruebas SHALL ejecutarse con su propio `npm test` (vitest local, `scripts/ocr-study/tests/**`), sin entrar en `npm test` raíz.
- CA: con el directorio presente, `npm ci && npm run lint && npm run typecheck && npm test && npm run build` pasan en la raíz; `npm --prefix scripts/ocr-study test` pasa por separado; el job `worker-image` de CI sigue en verde.
- CA (QA 2.ª, 1.a): el estudio **no es autónomo**: importa `local.ts` y `evaluate.ts` (que usan `zod`, `pdfjs-dist` y el alias `@` de la raíz), así que requiere `npm ci` raíz previo y su vitest declara ese alias; `study:ocr:setup` lo comprueba y avisa si falta.
- CA: el CI raíz **no** ejecuta las pruebas del estudio (decisión D2); el informe recoge su ejecución local como evidencia. Un job de CI propio queda como mejora opcional que decide Vidal. *(Cierra M1.)*

### Datos de prueba
**REQ-013-04.** THE conjunto de prueba SHALL generarse solo a partir de las facturas sintéticas de `tests/eval/fixtures/` y de plantillas sintéticas de `scripts/ocr-study/fixtures/`, nunca de documentos reales o de clientes.
- CA: `npm run study:ocr` solo lee PDF de esos dos directorios (lista blanca por ruta) y aborta antes de procesar nada si encuentra otro origen o un PDF cuyo hash no está en el manifiesto del conjunto. *(m6.)*

**REQ-013-05.** THE generador SHALL producir versiones «escaneadas» reproducibles (semilla fija) con esta matriz: resolución {150, 200, 300} dpi × degradación {limpia; ruido gaussiano; rotación ±1,5° (ambos sentidos); JPEG calidad 60; combinada «mala» = 150 dpi + ruido + rotación + JPEG 60}. La **vía base** para obtener la imagen es la **imagen embebida del PDF** (la misma que usa Spec 011 A1, sin canvas); **rasterizar con pdfjs + canvas** se mide como comparación (Spec 011 A2). *(m1.)*
- CA (P1, 3.ª pasada): un A4 a 300 dpi son 2480×3508 = **8 699 840 px**, y 200 dpi = 1654×2339 = 3 868 706 px (cabe por poco; un papel mayor ya no), 150 dpi = 2 174 960 px, frente al `maxImageSize` de 4 Mpx de la Spec 011 (D10, REQ-011-39), que hace que pdf.js **omita** la imagen sin emitir operador. Por tanto, **con el límite de 011 la vía embebida solo se evalúa a 150 y 200 dpi**; a 300 dpi devuelve «límite superado» (resultado esperado, igual que `unreadable/limit` en 011), **no excepción**, y los 300 dpi se miden **solo con la vía canvas (A2)**, cuyo entorno de estudio usa un límite elevado o sin límite, anotado en el informe como «solo estudio: 011 lo rechazaría en producción». No se redefine el límite de 011 ni se propone cambiarlo aquí.
- CA: el generador empaqueta cada imagen degradada en un PDF de una página (la «imagen embebida» es la degradada), con semilla fija.
- CA: con la semilla fija, dos ejecuciones producen imágenes idénticas (SHA-256 de cada una en el informe).
- CA: el informe lista el número exacto de imágenes (≥ 60 documentos base × 3 dpi × 5 degradaciones = 900).

**REQ-013-06.** THE conjunto SHALL tener **al menos 60 documentos base (≥ 30 de desarrollo y ≥ 30 ciegos)**, generados por plantillas con variación de proveedor, números, importes, tipos de IVA y **al menos 3 familias tipográficas** distintas, e incluir al menos 4 facturas en **italiano** (datos inventados, UID con dígito de control válido, IBAN de ejemplo; **2 en desarrollo y 2 en el ciego**), además de DE, EN y FR, con el ciego estratificado por idioma (cada idioma representado en ambos subconjuntos); y 1 caso con QR-factura sintético si Spec 011 ya dispone de uno. *(M3: tamaño y diversidad.)*
- CA: los casos nuevos se añaden en `scripts/ocr-study/fixtures/` con su verdad esperada; `tests/eval/cases.json` no se modifica.
- CA: se reserva un **subconjunto ciego de ≥ 30 documentos** que no se usa para ajustar el mapeo de confianza, el preprocesado ni los umbrales (REQ-013-24). *(N1: con 10 documentos el límite superior con 0 errores sería ≈ 28–30 %, no ≈ 10 %.)*
- CA (P4): el ciego **no comparte todo con desarrollo**: **al menos 1 de las 3 familias tipográficas (o 1 plantilla de maquetación) se reserva en exclusiva al ciego**, para medir algo de generalización a un diseño no visto. Aun así la ceguera es **parcial** (mismas plantillas generadoras, solo cambian datos y una familia), y con 2 documentos italianos en el ciego la exactitud en italiano es **indicativa**; ambos límites se declaran en el informe y en R3.
- CA (N7): los **ids del subconjunto ciego se fijan en el manifiesto y se commitean antes de la primera pasada de OCR**; T3–T6 solo ejecutan OCR sobre el subconjunto de desarrollo (el script rechaza los ids ciegos salvo con `--final`); las métricas del ciego se calculan **una sola vez, en T7**. Una repetición exacta (mismo commit, mismos datos) solo para comprobar la reproducibilidad no cuenta como segunda pasada de ajuste.

**REQ-013-07.** THE imágenes intermedias SHALL NOT persistirse tras la ejecución, salvo su hash y las métricas.
- CA: tras `npm run study:ocr` solo quedan el informe y los datos de métricas; las imágenes se escriben en un directorio temporal que el propio script borra, también en caso de error.

### Medición
**REQ-013-08.** THE script `npm run study:ocr` (precedido de `npm run study:ocr:setup`, que instala las dependencias aisladas con `--ignore-scripts`) SHALL ejecutar de principio a fin la generación, el OCR de cada opción medible y el informe, sin pasos manuales.
- CA: una máquina limpia con Node ≥ 22 reproduce el informe con un solo comando. Los aciertos por campo solo se garantizan iguales con las mismas versiones de modelo y **la misma variante del núcleo WASM**; si SIMD y no-SIMD cambian el texto reconocido, es Unknown hoy y el informe lo mide (una celda por variante) y fija la variante usada. *(m5.)*

**REQ-013-09.** THE medición SHALL ejecutarse **sin acceso a la red** y con los traineddata, el núcleo WASM y el worker de Tesseract.js cargados desde disco local (`langPath`, `corePath`, `workerPath`), porque Tesseract.js descarga los modelos de una CDN por defecto.
- CA: ejecución con la red cerrada completa sin error; el informe declara cómo se cerró: **contenedor con `--network none`** (no exige privilegios de root en el anfitrión) o, alternativamente, `unshare -n`. *(m5.)*

**REQ-013-10.** THE evaluación de exactitud SHALL reutilizar `tests/eval/evaluate.ts` y la forma de `cases.json` sin modificarlos, y calcular por campo: `correct`, `absent_ok`, `missing`, `wrong`, `invented` y *peligroso* (valor incorrecto con confianza ≥ 0,9). Campos: CHE, IBAN, `net_amount`, `vat_amount`, `total_amount`, fechas (emisión y vencimiento), número de factura, moneda, tipo de IVA.
- CA: tabla por campo × resolución × degradación × idioma, con n (documentos) por celda y marcado «indicativa» cuando n < 30 (REQ-013-25).

**REQ-013-11.** THE estudio SHALL medir el **error silencioso**: campo con valor incorrecto cuyas reglas deterministas de `lib/validation/` (IBAN mod 97, UID eCH-0097, `vat_amount`, `total_amount`, `dates`) resultan `ok`.
- CA: para cada error de IBAN y CHE, el informe indica si el dígito de control lo detectó; para importes, si lo detectó la aritmética. Se reporta la tasa de detección y la lista de errores no detectados.

**REQ-013-12.** THE estudio SHALL medir por opción y por página: tiempo de arranque, de obtención de la imagen y de OCR (p50 y p95), **memoria pico** (RSS), tamaño de despliegue (total y añadido) y fallos de obtención de imagen.
- CA (N2, N4): el tamaño se mide con un **`next build` real en la copia desechable de REQ-013-01** (o con `@vercel/nft` sobre el directorio aislado, si basta) y el trazado resultante, no con la suma de `du` (el trazado nft incluye y excluye distinto). Se mide primero la **línea base sin OCR** y después con OCR; U7 se evalúa sobre el **total trazado** de la función frente a 250 MB, y se informa también lo añadido, sin contar dos veces el canvas que `pdfjs-dist` ya trae como opcional. **Es una estimación local (P6):** el trazado de `next build` local no es el empaquetado de Vercel (puede incluir y excluir distinto); el valor definitivo queda `Pending` con OK de Vidal. Si se usa `git worktree`, se crea en HEAD detached (sin rama propia) y no se empuja.
- CA: los tiempos p50/p95 se calculan sobre **≥ 30 documentos distintos** por celda crítica, no sobre repeticiones de las mismas páginas (las repeticiones solo miden ruido de CPU y se informan aparte).
- CA: la memoria de A se mide también con el límite emulado (`docker run --memory`); **limitación declarada:** esa emulación no reproduce Fluid compute de Vercel; el valor definitivo requiere la prueba real, que queda `Pending` y solo con OK de Vidal.

**REQ-013-13.** THE estudio SHALL comparar las dos vías de obtención de imagen: (i) imagen embebida, sin canvas (vía base, alineada con Spec 011 A1) y (ii) rasterización con pdfjs + `@napi-rs/canvas` (Spec 011 A2). *(m1.)*
- CA: % de PDF escaneados sintéticos para los que la imagen embebida basta, y diferencia de exactitud, tiempo y tamaño frente a (ii); si Spec 011 cambia de opción, el informe lo refleja.
- CA (N9): la vía embebida se mide con el límite de imagen que fije la Spec 011 (`maxImageSize`, protección frente al «PDF bomba», S8), sin redefinirlo aquí; el valor usado consta en el informe y en el ADR. 011 está cambiando su diseño de límites (prefiltro con `pdf-lib`): se toma el límite **vigente en 011 al congelar esta spec** y, si 011 pasa a admitir imágenes mayores de 4 Mpx, los 300 dpi vuelven a la vía embebida sin tocar nada más.
- CA (P1): «% de PDF para los que la imagen embebida basta» se calcula **por resolución** y separa «omitida por límite» (a 300 dpi con el límite actual de 011, esperada) de «falló la extracción»; solo lo segundo cuenta contra U8. El informe lo comunica a 011: **un escaneo A4 a 300 dpi queda hoy fuera de su lector** (011 ya lo trata como `unreadable/limit`, R7).

**REQ-013-14.** THE estudio SHALL medir Tesseract con los modelos `best_int` y con los modelos por defecto (4.0.0) en DE, FR, IT y EN, informando de la diferencia de exactitud frente al tamaño y del efecto de mezclar idiomas (`deu+eng`, `fra+eng`) frente a un solo idioma.
- CA: tabla idioma × modelo × exactitud de dígitos y de campos de texto.

### Del texto OCR a los campos (M2)
**REQ-013-23.** THE estudio SHALL separar y medir por capas: (1) **OCR → texto** (calidad del texto reconocido frente a las líneas de la verdad: exactitud de los tokens que importan, dígitos de IBAN y CHE e importes) y (2) **texto → campos**, usando `extractFromLines` de `lib/ai/providers/local.ts` importada **en solo lectura**, alimentada por líneas que reconstruye un **adaptador de estudio** en `scripts/ocr-study/lines.ts`.
- CA: el adaptador agrupa las palabras de Tesseract (bbox + confianza) por proximidad vertical (tolerancia = fracción de la altura mediana de línea, documentada) y las ordena por posición horizontal; sus reglas se documentan en el informe y tiene pruebas propias antes del código.
- CA: el informe atribuye cada error a OCR (la línea reconstruida difiere de la esperada) o a extracción (la línea es correcta y la regla falla); como referencia, `extractFromLines` sobre las líneas perfectas es el techo (el conjunto `tests/eval/` ya lo acierta entero).
- CA: el adaptador es **código de estudio**, no de producción; si hay go, convertirlo en producción exige otra spec.
- CA: el «techo» con líneas perfectas se midió con el agrupador de `pdfTextLines` (`Math.round(y)`), no con el adaptador del estudio (tolerancia vertical relativa); el ADR deja escrito que un adaptador de producción habría que volver a medirlo.

### Confianza y revisión humana (constitución §4.1, §4.2)
**REQ-013-15.** THE mapeo propuesto de confianza SHALL cumplir: ningún campo leído por OCR supera `AI_MIN_CONFIDENCE` (0,8) por sí solo. Propuesta (se valida en el estudio, no se codifica): `confianza = min(0,79, confianza_palabra_tesseract/100 × 0,85)`; si el dígito de control del campo falla, `confianza ≤ 0,3`. **Orden de aplicación (N6):** el mapeo se aplica **después** de `extractFromLines` (que fija confianzas propias de 0,95/0,9/0,6, `local.ts:19-27`) y **antes** de `evaluateCase`; la confianza de salida sustituye por completo a la de `extractFromLines`.
- CA (de calidad, no tautológico): sobre el subconjunto ciego, **curva de calibración** (confianza de Tesseract por tramos frente a acierto real) y tasa de error por tramo; si la curva no discrimina, el ADR lo registra como motivo de no-go para campos libres.
- *(Retirado el CA «0 campos peligrosos por construcción»: con el tope 0,79 es tautología; la calidad real se mide con U1/U2 y el error silencioso. El estudio solo verifica que el tope se aplica.)* *(m4.)*
- Nota: si hay go, el mapeo deberá cubrir también `schema_version` 2 de Spec 010 (`vat_breakdown`).

**REQ-013-29.** THE adaptador SHALL conservar la **procedencia línea → palabras** (bbox y confianza de Tesseract) para poder atribuir cada valor extraído a sus palabras, y la métrica de campo peligroso SHALL definirse para el OCR sin depender de las confianzas fijas de `local.ts`. *(N6.)*
- CA (casado valor → palabras): el valor extraído se normaliza (espacios, `'`, separadores de IBAN/CHE) y se busca como secuencia de tokens dentro de la línea de origen; la confianza cruda del campo es el **mínimo** de las confianzas de las palabras casadas. Antes de casar se normalizan **fechas** (formatos DE/FR/IT/EN → ISO, y a la inversa para buscar en la línea) e **importes** (separadores `'`, `.` y `,`, decimales); los campos **derivados o no literales** (`net_amount`/`vat_amount` deducidos por aritmética, `vat_rate`, `currency` inferidos) reciben 0,3, se **informan aparte y quedan fuera de la curva de calibración** para no sesgarla (P5). Un valor sin palabras identificables recibe confianza **0,3** y se informa el número de casos.
- CA (peligroso-OCR): campo **peligroso-OCR** = valor incorrecto (`wrong` o `invented`) cuya confianza cruda de Tesseract (mínimo de sus palabras, antes del tope) es ≥ 90. Como `evaluate.ts` fija 0,9 y no se modifica, se llama dos veces a `evaluateCase`: con la confianza cruda/100 (métrica peligroso-OCR) y con la confianza mapeada (comprobación de que el tope 0,79 se aplica). La primera responde si la confianza de Tesseract engaña; la segunda no mide calidad.

**REQ-013-16.** THE ADR SHALL establecer que, si hay go, todo documento leído por OCR va a la bandeja de revisión y que no existe aprobación automática por OCR.
- CA: el ADR indica que un diagnóstico nuevo (p. ej. `ocr_applied`) exigiría ampliar el `check` de `documents.extraction_diagnostic` (hoy solo `no_text_layer`, spec 006), es decir, una migración aditiva (ADR-0012 §2), a especificar aparte; este estudio no la crea.
- CA: **Unknown, a verificar en el plan (tarea de lectura):** cómo tratan hoy `doubtfulFields`, `auto_approvable` y la bandeja a un documento cuyos campos están todos en 0,79 con todas las reglas en `ok` (¿«Listo para aprobar»?). El ADR recoge el resultado y, si hiciera falta un aviso propio, lo propone; no se afirma «aviso propio» sin esa comprobación. *(m4.)*

### Rigor estadístico (M3)
**REQ-013-24.** THE criterios U1–U8 SHALL **congelarse antes de ver cifras** (commit de la spec aprobada) y evaluarse sobre el subconjunto ciego (REQ-013-06), calculado una sola vez (N7); el informe SHALL dar, junto a cada tasa, el **intervalo de confianza al 95 %** (Wilson; «regla de tres» cuando haya 0 observados) con **n = número de documentos del ciego**, no de variantes ni de imágenes (N1: las variantes del mismo texto no son muestras independientes; se agrupan por documento).
- CA: «0 errores observados» se presenta como **evidencia débil** con su límite superior: con n = 10 documentos ≈ 28 % (Wilson 27,8 %; regla de tres 30 %) y con n = 30 ≈ 11 % (Wilson 11,4 %; regla de tres 10 %). Una exactitud del 100 % tiene un límite inferior de Wilson ≈ 72 % con n = 10 y ≈ 89 % con n = 30. U2 ≤ 1 % no es demostrable con n = 30 (haría falta del orden de 300 observaciones independientes) y, evaluada por documento, **solo admite 0 documentos con error** (1 de 30 = 3,3 % > 1 %; tampoco cabe en el ≤ 3 % de la variante mala): se declara así para no aparentar una tolerancia que no existe (P3).
- CA: por eso **U1–U4 son umbrales de alarma, no pruebas** (D3): si el valor observado los incumple, es motivo de no-go o de pregunta a Vidal; si los cumple, **no demuestra** el umbral, y la decisión de go la toma Vidal con el intervalo delante (regla 5).
- Limitación declarada: las 900 imágenes son variantes de 60 textos, no 900 muestras independientes; el generador usa fuentes limpias, lo que favorece el sí; un escaneo real (manchas, sombras, foto de móvil) puede ser peor (D8).

**REQ-013-25.** THE informe SHALL definir y aplicar estos términos: **campos clave** = CHE, IBAN, `total_amount`, `invoice_date` (emisión), `invoice_number`; **denominador** de cada tasa = campos con valor esperado no nulo en la verdad; **unidad estadística = documento (P3)**: U1 y U2 se evalúan **por documento** (un documento cuenta 1 si tiene ≥ 1 error silencioso en el grupo de campos; n = documentos del ciego); U3 y U4 se evalúan **por campo**, con una observación por (documento, campo) y n = documentos con valor esperado para ese campo; las variantes base y mala se evalúan por separado y **nunca se mezclan en un mismo n**; las tasas de campos agregadas son descriptivas y no entran en un IC; una celda con n < 30 documentos (p. ej. un solo idioma dentro del ciego) se marca «indicativa» y no decide por sí sola, y la decisión se toma sobre el agregado del ciego (n ≥ 30) y por variante (base / mala).
- CA: toda tabla del informe lleva su n (documentos) y su denominador (campos).

### Verificación de límites de Vercel (M4)
**REQ-013-26.** THE plan SHALL incluir una tarea de **solo lectura** para verificar los límites de Vercel Hobby aún Unknown (memoria y timeout por defecto y máximo) mediante la documentación y, con OK de Vidal, `vercel inspect <url> --json` sobre un despliegue **ya existente** (campos `timeout`/`memorySize`) o el panel.
- CA: hasta entonces U5 y U6 se escriben como fracción del valor verificado; la tarea no despliega ni cambia ajustes.

### Privacidad, nDSG y cadena de suministro
**REQ-013-17.** THE estudio y, si hay go, cualquier implementación SHALL procesar el documento **íntegramente en infraestructura propia**: función de Vercel (región `fra1`, la misma que ya procesa el PDF con `local`) o contenedor en el PC de Vidal; nada se envía a terceros ni a servicios de OCR externos.
- CA: la medición con red cerrada (REQ-013-09) es la evidencia; el ADR lo declara.
- Nota explícita: igual que en ADR-0012 §1, **el consentimiento nDSG por espacio no aplica** al ser local; si se añadiera un OCR en la nube, volvería a ser obligatorio (constitución §5.2).

**REQ-013-18.** THE logs del estudio y de una futura implementación SHALL contener solo ids, conteos, tiempos y códigos (nunca el texto reconocido ni valores de campos), y las imágenes intermedias SHALL vivir solo en memoria o en un directorio temporal borrado al terminar.
- CA: test que ejecuta el OCR con una factura sintética con valores marcadores y comprueba que ninguno aparece en stdout/stderr ni en ningún fichero de salida (informe y datos crudos); el test cubre también la salida de vitest en caso de fallo de aserción (que imprime el valor real).
- CA: si en una spec futura se persistiera alguna imagen, heredaría la retención de 90 días de ADR-0005 y se borraría con su documento.

**REQ-013-27.** THE ADR SHALL prohibir que una implementación **descargue traineddata, núcleo o worker en caliente** (CDN, jsDelivr, `tessdata.*`) desde producción: irían a un tercero y filtrarían IP y uso. Los modelos se empaquetan y se suman al tamaño de U7.
- CA: el estudio fuerza rutas locales (REQ-013-09) y el informe registra el hash de cada modelo empaquetado. *(nDSG, QA.)*

**REQ-013-28.** THE métricas y datos crudos archivados en `docs/qa/` SHALL contener cifras, ids de caso y hashes, **nunca el texto OCR bruto** ni valores de campos, ni siquiera los sintéticos.
- CA: test sobre los ficheros de salida. (Así el mismo código es seguro si algún día se alimentara con documentos reales, que hoy están prohibidos.) *(nDSG, QA.)*

### Cierre
**REQ-013-19.** THE informe `docs/qa/AAAA-MM-DD-estudio-ocr.md` SHALL contener: entorno exacto (SO, CPU, Node, versiones de paquetes y de modelos), comando de reproducción, matriz de pruebas, tablas de exactitud con n e intervalos, error silencioso, tiempos, memoria, tamaños, la tabla U1–U8 con su veredicto por opción, y las limitaciones (qué no se midió), cada dato con etiqueta Verified/Implemented/Proposed/Pending/Unknown.
- CA: ninguna cifra sin comando o archivo de datos que la respalde.

**REQ-013-20.** WHEN el estudio termine, THE `architect` SHALL redactar `docs/adr/0017-ocr-local-tesseract.md` con estado «Propuesto» y una de estas decisiones: **go** (opción X), **go condicionado** (a qué), **no-go**; con alternativas descartadas, consecuencias, coste de implementación estimado y qué spec posterior haría falta.
- CA: el ADR no cambia a «Aceptado» sin respuesta expresa de Vidal.
- CA: ningún código de producción de OCR se escribe hasta ese OK, aunque el resultado sea go.

**REQ-013-21.** THE ADR SHALL recoger como oportunidad, sin decidirla, la relación con Spec 011 y Spec 010.
- CA: texto del ADR (ver «Interacciones»).

## Criterios de go/no-go (Propuesta; los aprueba Vidal y se congelan al aprobarse)
Se evalúan sobre el **subconjunto ciego (≥ 30 documentos)**, en la variante **base** (200 dpi, limpia) y la **mala** (150 dpi + ruido + rotación + JPEG 60), con los términos de REQ-013-25 y el intervalo de REQ-013-24. **U1–U4 son umbrales de alarma, no pruebas estadísticas** (REQ-013-24, D3). Las cifras con * se expresan como fracción del valor verificado de Vercel (REQ-013-26).

| # | Criterio | Umbral propuesto | Aplica a |
|---|---|---|---|
| U1 | Error silencioso en IBAN y CHE (valor incorrecto con dígito de control `ok`) | **0 observados** y límite superior del IC95 % presentado y aceptado por Vidal (REQ-013-24) | A, B |
| U2 | Error silencioso en importes, fechas y número (reglas `ok`), sobre campos con valor esperado | ≤ 1 % en base; ≤ 3 % en mala (con IC) | A, B |
| U3 | Exactitud (`correct` sobre campos con valor esperado), base: CHE, IBAN, total, neto/IVA y fechas ≥ 95 %; número de factura ≥ 90 % | ver columna central | A, B |
| U4 | Variante mala: fallo seguro (lo no leído queda vacío o detectado por reglas) y recuperación de **campos clave** (CHE, IBAN, total, fecha de emisión, número) | ≥ 70 % de los campos clave con valor esperado | A, B |
| U5 | Tiempo por página (p95, ≥ 30 documentos distintos), incluido arranque en frío en A | ≤ 15 s en A y ≤ 10 s en B | A, B |
| U5b | Tiempo respecto al límite de Vercel | ≤ 50 % del timeout verificado* | A |
| U5+U5b | Prioridad (N3) | **Se aplica el más estricto**: el límite efectivo de A es el menor de 15 s y el 50 % del timeout verificado; el informe publica ambos y cuál manda | A |
| U6 | Memoria pico | ≤ 70 % de la memoria verificada* en A; ≤ 1 GB en B | A, B |
| U7 | **Tamaño total trazado** de la función de extracción (existente + OCR: JS, un núcleo WASM, modelos, canvas si se usa), medido con `next build` real en copia desechable y comparado con la línea base sin OCR (N2) | Total ≤ 50 % de 250 MB = **≤ 125 MB** en A (250 MB es Verified); además se informa lo añadido. La suma de piezas sueltas (≈ 112 MB en el peor caso) no discrimina y no se usa | A |
| U8 | Fiabilidad y privacidad | 100 % de las imágenes **no omitidas por el límite de 011** (150/200 dpi en la vía embebida; todas en la vía canvas) obtenidas sin excepción; medición completa sin red; 0 valores en logs y ficheros de salida (REQ-013-09/18/28) | A, B |

**Regla de decisión (Propuesta):**
1. Si ninguna opción **medida** cumple U1, U8 y U3 → **no-go** (se queda la opción D). Resultado válido; el ADR explica qué se aprendió.
2. Si A cumple todo lo que le aplica (U1–U8) → **recomendación de go para A**; la decisión es de Vidal con el intervalo delante (REQ-013-24).
3. Si solo B cumple todo lo que le aplica (U1–U6 y U8; U7 no aplica a B) → **go condicionado a B**: exige una spec de arquitectura (cómo llega el PDF al contenedor, qué pasa con el PC apagado, ADR-0006 y spec 008), que este estudio no da por aprobada. Si B no pudo medirse (Unknown, plan P1), **B no puede ganar**: el resultado es go para A o no-go, y el ADR dice que B quedó sin medir.
4. **Go acotado por idioma** solo si cada idioma evaluado tiene n ≥ 30 documentos (REQ-013-25). Con el ciego previsto no se alcanza por idioma: la decisión se toma sobre el agregado y la exactitud por idioma se informa como **indicativa**, sin habilitar por sí sola la regla 4; Vidal puede pedir acotar con ese dato delante o ampliar el ciego por idioma.
6. Si ninguna de las reglas 2–4 aplica pero la opción medida cumple U1, U3 y U8 e incumple otros (p. ej. U5, U6 o U7 en A con B sin medir) → **recomendación de go condicionado**: el ADR enumera los U incumplidos y qué habría que cambiar o verificar (p. ej. un límite de Vercel aún Unknown); decide Vidal. No es no-go por defecto.
5. Un umbral incumplido por poco no se «redondea» ni se reajusta tras ver cifras: lo decide Vidal con el dato delante.

## Interacciones con otras specs (sin decidir)
- **Spec 011 (QR-factura):** su estudio recomienda leer la imagen **embebida** con `pdfjs-dist` + `jsqr`, sin canvas (A1, 74 ms en su spike), y deja canvas como A2 con Unknown en Vercel. Este estudio adopta la misma vía base (REQ-013-05/13) para no producir dos conclusiones contradictorias sobre canvas, y usa el límite de imagen (`maxImageSize`, «PDF bomba», S8) que fije 011 sin redefinirlo. Una factura escaneada con QR podría leerse sin OCR (IBAN, referencia e importe estructurados); con QR válido, el OCR solo aportaría proveedor, número, fechas e IVA. No se decide cómo se combinan.
- **Spec 010 (IVA mixto y líneas):** el OCR de tablas con varios tipos de IVA es el caso más frágil; el conjunto incluye casos sintéticos con IVA mixto y el informe declara si las líneas se leen o se dejan a revisión. Si hay go, el mapeo OCR deberá cubrir `schema_version` 2 (`vat_breakdown`).
- **Spec 006:** si hay go, `no_text_layer` deja de ser terminal: pasaría a ser la condición que dispara el OCR, sin cambiar la regla de revisión humana.

## Casos límite
- PDF mixto (páginas con texto y páginas escaneadas): decidir por página si se aplica OCR y qué diagnóstico se muestra.
- PDF escaneado con imagen enorme (> 4 MB en Vercel, `MEMORY.md`) o «PDF bomba»: se mide con el `maxImageSize` de Spec 011: lo que lo supera (p. ej. A4 a 300 dpi, 8,7 Mpx) se registra como «límite superado», no como fallo, y se rechaza en producción; no se redefine el límite aquí.
- Páginas múltiples: tiempo y memoria crecen por página; se miden 1, 3 y 10 páginas y se propone un tope.
- Imagen en blanco o ilegible: el OCR devuelve vacío o basura; no puede producir `invented` con confianza ≥ 0,8.
- Documento con capa de texto basura sobre una imagen: hoy `local` lo leería mal sin avisar; se anota como riesgo, no se resuelve aquí.
- Dígitos confundidos (0/O, 1/l, 5/S, `'` del importe suizo): se miden aparte en IBAN, CHE e importes.
- Tesseract devuelve confianza alta con texto erróneo: la calibración de REQ-013-15 lo detecta.
- Idioma del documento distinto del idioma del espacio (`workspaces.locale`): el estudio mide siempre los cuatro idiomas, no depende de la configuración del espacio.
- QR vectorial (sin imagen embebida) en un PDF escaneado: la vía embebida no lo ve; se registra cuántos casos son (coherente con REQ-011-14).

## Seguridad y autorización
- No hay endpoint, tabla ni permiso nuevo en este estudio. Sin migraciones, sin RLS que tocar.
- Una implementación futura heredará: aislamiento por espacio (RLS forzada), `service_role` solo en servidor, sin nuevos secretos; un contenedor B correría sin root, con límites de CPU y memoria y sin puertos públicos (constitución §6.3, spec 008).
- Cadena de suministro: versiones exactas, lockfile aislado, `npm ci --ignore-scripts`, hash de modelos, revisión de avisos de seguridad antes de cualquier integración (REQ-013-02, REQ-013-27).

## Estrategia de validación
- **Reproducible por diseño:** un único comando (`npm run study:ocr`), semilla fija, versiones fijadas en el lockfile aislado, hashes de imagen y de modelo en el informe.
- **El estudio se valida a sí mismo:** pruebas unitarias (vitest propio de `scripts/ocr-study/`) del generador de degradaciones (determinismo, dimensiones, borrado en error), del adaptador de líneas, del cálculo de error silencioso, intervalos y calibración, y de la ausencia de texto en las salidas, escritas antes del código del script (TDD, como `tests/eval/evaluate.test.ts`).
- **Revisión independiente:** quien implementa el script no lo revisa (`AGENTS.md`); revisan `qa` (informe, script, estadística) y `security` (REQ-013-02/09/17/18/27/28).
- **Dónde vive el código:** rama `spike/013-ocr-tesseract` y carpeta aislada `scripts/ocr-study/` con `package.json` propio; solo ese directorio, el informe, el ADR y las cuatro líneas en tres ficheros de la raíz de REQ-013-01 llegan a `main`, con OK de Vidal al merge. La medición del trazado se hace en una copia desechable que no se empuja.

## Decisiones de Vidal
Recomendación del `architect`, marcada **Propuesta**. Pendiente de respuesta; ninguna está aprobada.

| # | Pregunta | Decisión (Propuesta) | Alternativa descartada |
|---|---|---|---|
| D1 | ¿Qué opciones se miden? | **A y B medidas; C solo documentada; D como línea base.** | Medir también un VPS remoto: sin servidor contratado y fuera del coste cero (constitución §1.2) |
| D2 | ¿Dónde vive el código del estudio y cómo se prueba? | **Rama `spike/013-ocr-tesseract` + `scripts/ocr-study/` con `package.json` y vitest propios, fuera de tsc/ESLint/vitest raíz (cuatro líneas en tres ficheros, REQ-013-01, sin `.dockerignore`); sus pruebas no corren en el CI raíz; el `next build` del trazado se hace en una copia desechable que no se empuja** | Dependencias en el `package.json` raíz: contamina el build y el lock de Vercel. Job de CI propio ya: coste de mantenimiento para un estudio puntual (queda como opcional). Medir el trazado en la propia rama: obligaría a tocar `app/` y el `package.json` raíz, contra REQ-013-01 |
| D3 | ¿Con qué umbrales se decide y con qué muestra? | **U1–U8 congeladas al aprobar la spec; ≥ 60 documentos base (≥ 30 de desarrollo, ≥ 30 ciegos con ids fijados antes de la primera pasada y medidos una sola vez); intervalos de Wilson por documento; U1–U4 como umbrales de alarma (no pruebas) con el intervalo delante; U1 = 0 observados con su límite superior (≈ 11 % con n = 30) aceptado por ti** | Ciego de ≥ 10 documentos: límite superior con 0 errores ≈ 28–30 %, todas las celdas «indicativas» y nada decidible. Decidir «a ojo» tras ver las cifras: sesgo hacia el sí. Exigir «0 errores» o «≤ 1 %» como prueba: no demostrable con 30 documentos |
| D4 | ¿Qué confianza puede dar el OCR? | **Tope 0,79 (< 0,8): todo campo OCR es «dudoso» y todo documento OCR va a revisión; sin aprobación automática** | Dejar subir a ≥ 0,8 cuando el dígito de control pase: abre la puerta a aprobar facturas leídas por OCR sin que nadie las mire (constitución §4.1/§4.2) |
| D5 | ¿Se toca Vercel durante el estudio? | **No se despliega. Solo lectura: documentación y, con tu OK, `vercel inspect` de un despliegue ya existente para fijar memoria y timeout (REQ-013-26); memoria emulada en local; Preview solo si hay «go para A» y lo pides** | Desplegar un Preview para medir ya: contradice constitución §1.3 y deja basura en el proyecto de producción |
| D6 | ¿Qué idiomas y modelos? | **DE, FR, IT y EN; comparar `best_int` y modelo por defecto**; un idioma puede quedar fuera (go acotado) | Solo DE+EN: deja sin medir francés e italiano suizos |
| D7 | ¿Se mezcla con el estudio de la spec 011? | **No se mezclan, pero se alinean: misma vía base (imagen embebida sin canvas, A1) y canvas como comparación.** El ADR anota la oportunidad del QR | Un único estudio «imagen + OCR + QR»: ata dos decisiones y retrasa ambas. Medir cada uno con una vía distinta: dos conclusiones contradictorias sobre canvas |
| D8 | ¿Aportas escaneos reales anonimizados? | **No: solo sintéticos** (ADR-0014). Límite declarado: un escaneo sintético no equivale a uno real | Facturas reales de tus clientes: prohibidas hoy; con tu aprobación y anonimizadas a mano serían más realistas, pero no se piden |
| D9 | ¿A quién cae `scripts/ocr-study/` y los ficheros de la raíz que toca el estudio? | **Implementador `ai`, con su ámbito ampliado de forma explícita, solo para esta spec y por nombre, a: `scripts/ocr-study/**`, una línea en `exclude` de `tsconfig.json`, una en los ignores de `eslint.config.mjs` y dos líneas de scripts en `package.json` raíz (N5). Sin `.dockerignore`. Dueño de la ampliación: tú; se anota en el journal y en el ADR, `AGENTS.md` no se edita sin tu OK; revisan `qa` y `security`. `architect` escribe además `docs/qa/`, journal y `MEMORY.md` por el rol docs-keeper del encargo (no están en su ámbito de `AGENTS.md`)** | Ampliar el ámbito de `qa` (`tests/**`): revisaría su propio trabajo. Que lo haga `architect`: tiene prohibido escribir código. Repartir los ficheros de la raíz a `devops` (`.github/`, `deploy/`, `docker/`): sus ámbitos tampoco incluyen esos ficheros y añade un agente por cuatro líneas |

### Diferencias detectadas
| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Dónde corre la extracción | Hoy en Vercel (`/api/steps/extract`, `localProvider`) | El worker solo sondea y llama a n8n; no sirve HTTP y tiene 128 MB (spec 007/008) | La opción B implica una arquitectura nueva; se mide, no se diseña (regla 3) |
| Descarga de modelos | Tesseract.js por defecto baja los traineddata de una CDN | Constitución §5 y ADR-0012: nada sale; el entorno de medición es offline | REQ-013-09, REQ-013-27 |
| Ámbito de agentes | `AGENTS.md`: `architect` no escribe código; `qa` solo `tests/**`; `ai` solo `lib/ai/**`, `tests/contract/`; **`scripts/` no está asignado a nadie** | El estudio necesita un script | D9: ampliación explícita puntual, pendiente de tu respuesta |
| `AGENTS.md` regla 5 y ADR-0012 §2 (migraciones aditivas) | El estudio no crea migraciones | Si hay go habrá una (`extraction_diagnostic`) | REQ-013-16; se aplicará según ADR-0012 §2 con informe posterior, no aquí |
| Rasterización | 013 original: pdfjs + canvas como vía base | Spec 011: imagen embebida sin canvas como vía base | REQ-013-05/13 alineadas con 011 |
| Medición del trazado | `next build` real «en la rama aislada» (REQ-013-12 antes) | Exige una ruta en `app/` y dependencias raíz: choca con REQ-013-01 | Copia desechable que no se empuja (REQ-013-01, 12) |
| Ficheros de la raíz | `.dockerignore` «para `worker-image`» | `docker/worker.Dockerfile` copia rutas explícitas: no protege nada | Eliminado (REQ-013-01) |

## Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | Memoria (1024 MB) y timeout de Vercel Hobby sin contrastar (solo 250 MB es Verified) | Unknown | REQ-013-26; U5/U6 como fracción del valor verificado |
| R2 | El binario nativo de canvas o el WASM fallan en el runtime serverless como ya pasó con el «fake worker» de pdfjs | Pending | Vía base sin canvas; emulación local; prueba real solo con OK |
| R3 | Escaneos sintéticos demasiado limpios y 60 textos base dan una exactitud engañosa; el ciego comparte plantillas con desarrollo | Proposed (mitigado) | Degradación combinada, ≥ 3 tipografías con 1 reservada al ciego, ciego de ≥ 30 documentos, intervalos por documento, U1–U4 como alarma; el informe declara que la ceguera es parcial |
| R13 | La ceguera del subconjunto no es verificable si el mismo agente genera, ajusta y mide | Proposed (mitigado) | REQ-013-06: ids commiteados antes de la primera pasada, `--final` y métricas del ciego una sola vez en T7; lo revisa `qa` |
| R4 | Confianza de Tesseract mal calibrada: errores con confianza alta | Pending | REQ-013-15, curva de calibración sobre el subconjunto ciego; el tope 0,79 y las reglas deterministas son la red |
| R5 | El dígito de control no detecta todos los errores (transposiciones en el UID) | Pending | REQ-013-11 mide la tasa real; U1 exige 0 observados con su límite superior |
| R6 | Con la opción B el PC apagado detiene el OCR | Verified por diseño (spec 008 R1) | Los trabajos esperan en la cola; el ADR lo recoge como coste |
| R7 | Memoria y tiempo crecen con páginas múltiples y 300 dpi | Pending | Casos límite: 1/3/10 páginas y tope |
| R8 | Licencia de los modelos traineddata originales | Unknown | Verificar antes del ADR (las de los paquetes npm ya están Verified) |
| R9 | Tamaños medidos solo en Linux x64; traineddata y tiempos sin reproducción independiente | Implemented / Unknown en Vercel | REQ-013-12: se repiten con `next build` real y con el entorno de emulación |
| R10 | Variante SIMD / no-SIMD del WASM puede cambiar el texto | Unknown | REQ-013-08: se mide y se fija la variante |
| R11 | Cómo trata la bandeja un documento OCR con todo en 0,79 y reglas `ok` | Unknown | REQ-013-16: tarea de lectura en el plan |
| R12 | El ámbito de agentes no cubre `scripts/` | Pending | D9 |

## Trazabilidad de la segunda revisión independiente (`qa-cierres.md`)
| Hallazgo | Estado | REQ / sección que lo cierra |
|---|---|---|
| N1 · ciego de 10 documentos, IC mal calculado, n por variantes | Cerrado en el texto (ciego ≥ 30, n = documentos, cifras 28–30 % / 11 %); la elección entre ciego ≥ 30 y «umbral de alarma» es de Vidal | REQ-013-06, 24, 25; tabla U; D3 |
| N2 · U7 no discrimina | Cerrado | REQ-013-12; U7 (total trazado frente a 250 MB, línea base sin OCR) |
| N3 · U5 frente a U5b | Cerrado | Fila «U5+U5b» (prevalece el más estricto) |
| N4 · `next build` contra REQ-013-01 | Cerrado en el texto (copia desechable no empujada); falta confirmarlo en T6 | REQ-013-01, 12; D2; Diferencias |
| N5 · T2 fuera del ámbito de D9 | Cerrado en el texto como Propuesta; **pendiente de Vidal** | REQ-013-01; D9; R12 |
| N6 · confianza por campo y métrica «peligroso» | Cerrado | REQ-013-15 (orden), 29 (procedencia, peligroso-OCR) |
| N7 · ceguera verificable | Cerrado | REQ-013-06; R13; T3, T7 |
| N8 · REQ-013-03 huérfano; regla 3; T10 | REQ-013-03 → T9 y regla 3 cerrados; **T10 queda mitigado, no resuelto del todo** (ver `tasks.md`) | REQ-013-03; regla de decisión 3 |
| N9 · «PDF bomba» (`maxImageSize` de 011) | **Parcial en la 2.ª ronda** (la referencia produjo la contradicción P1); cerrado en la 3.ª pasada al reescribir REQ-013-05/13 y el caso límite | REQ-013-05, 13; Casos límite; Interacciones |
| N10 · `.dockerignore` innecesario | Cerrado (eliminado) | REQ-013-01, 22; Contexto verificado |
| m2 (2.ª) · autonomía del estudio, «cuatro» líneas | Cerrado | REQ-013-01, 22 |
| m3 (2.ª) · ámbito `AGENTS.md` | Propuesta en D9, **pendiente de Vidal** | D9; Diferencias; R12 |
| nDSG (2.ª) · salida de vitest con el valor real | Cerrado | REQ-013-18 |
| (c) techo medido con el agrupador de pdf.js | Cerrado | REQ-013-23 |

## Trazabilidad de la tercera pasada (`qa-tercera-pasada.md`)
| Hallazgo | Estado | REQ / sección que lo cierra |
|---|---|---|
| P1 · 300 dpi frente a `maxImageSize` de 011 | Cerrado en el texto (300 dpi solo por canvas; «límite superado» no es fallo; U8 ajustado); depende de lo que 011 fije al congelar | REQ-013-05, 13; U8; Casos límite |
| P2 · huecos de la regla de decisión | Cerrado en el texto (reglas 2, 4 y nueva 6) | Regla de decisión |
| P3 · unidad estadística y U2 | Cerrado en el texto (unidad = documento para U1/U2; U2 solo admite 0 con n = 30) | REQ-013-24, 25 |
| P4 · ciego con plantillas y fuentes compartidas; IT 2–4 | **Parcial**: tipografía reservada y IT 2/2 en el texto; la ceguera sigue siendo parcial y se declara | REQ-013-06; R3 |
| P5 · casado valor → palabras | Cerrado en el texto | REQ-013-29 |
| P6 · trazado local ≠ Vercel; worktree | Cerrado en el texto (estimación local, valor Vercel Pending) | REQ-013-12 |
| P7 · trazabilidad sobrestimaba N9 | Cerrado (corregida arriba) | Esta tabla |
| T10 · independencia | Etiquetada «revisión parcialmente independiente»; la decisión de aceptarla es de Vidal | `tasks.md` T10 |

## Trazabilidad de la primera revisión QA (`qa-especificacion.md`)
| Hallazgo | Estado | REQ / sección que lo cierra |
|---|---|---|
| M1 · aislamiento en CI (tsconfig, ESLint, vitest) | Cerrado | REQ-013-01, 02, 22; D2 |
| M2 · adaptador OCR → campos | Cerrado | REQ-013-23 |
| M3 · potencia estadística, campos clave, denominadores, CA tautológico | Cerrado | REQ-013-06, 15, 24, 25; tabla U; R3 |
| M4 · límites de Vercel | Cerrado (250 MB Verified; resto Unknown con tarea) | «Contexto verificado», REQ-013-26, R1, D5 |
| m1 · coherencia con Spec 011 | Cerrado | Cabecera, REQ-013-05/13, Interacciones, D7 |
| m2 · `npm ci` y contexto de `worker-image` | Cerrado (sin `.dockerignore`, ver N10) | REQ-013-01, 22 |
| m3 · ámbito en `AGENTS.md` | Pendiente de Vidal | Diferencias, D9, R12 |
| m4 · 0,79 y revisión; `auto_approvable` | Cerrado la parte tautológica; el resto queda Unknown con tarea | REQ-013-15, 16, R11 |
| m5 · criterios con huecos (U5/U6, `--network none`, SIMD) | Cerrado | tabla U, REQ-013-08/09/12 |
| m6 · EARS e IDs, ambigüedad de REQ-013-04 | Cerrado (lista blanca por ruta y hash) | REQ-013-04 |
| m7 · cadena de suministro, fuga en salidas, versión del núcleo | Cerrado | REQ-013-02, 18, 27, 28 |
| nDSG · texto OCR en métricas; descarga en caliente | Cerrado | REQ-013-27, 28 |

## Siguiente paso
Respuesta de Vidal a D1–D9 (en especial D3 y D9) y aprobación de la spec y del plan (`plan.md`, `tasks.md`). Solo entonces se ejecuta el estudio. Tras él, ADR-0017 «Propuesto» y nueva decisión de Vidal; **ningún código de OCR en producción hasta su OK expreso**.

---
© 2026 VIDAL ECOSYSTEM.
