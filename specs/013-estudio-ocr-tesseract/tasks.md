# Tareas · Spec 013 · Estudio de OCR local con Tesseract

- **Estado:** Aprobado por Vidal el 2026-12-19 junto con `spec.md` (D1–D9 en su recomendación). **10 tareas** (máximo permitido). Ninguna toca producción.
- **Reglas:** un agente ejecuta y **otro distinto revisa** (revisión independiente); cada tarea sigue TDD cuando produce código (test que falla → código → verde → refactor); cada tarea deja un informe con etiquetas Verified/Implemented/Proposed/Pending/Unknown y distingue «revisión propia» de «revisión independiente».
- **Ámbito:** la ejecución por `ai` en `scripts/ocr-study/**` depende de D9 (ampliación explícita y puntual, por nombre: `scripts/ocr-study/**` y cuatro líneas en `tsconfig.json`, `eslint.config.mjs` y `package.json` raíz); sin ella, se pide reparto antes de T2 y T2 no toca esos ficheros. `architect` escribe `docs/qa/`, journal y `MEMORY.md` por el rol docs-keeper (no están en su ámbito de `AGENTS.md`).

| ID | Tarea | Ejecuta | Revisa (independiente) | Requisitos | Depende de |
|---|---|---|---|---|---|
| T1 | Verificar Unknown: límites de Vercel, bandeja con campos a 0,79, licencias de modelos | `architect` | `qa` | REQ-013-26, 16; R1, R8, R11 | G0 |
| T2 | Andamiaje aislado de `scripts/ocr-study/` y cuatro líneas de exclusión/scripts (sin `.dockerignore`) | `ai` | `security` + `qa` | REQ-013-01, 02, 22 | G0 |
| T3 | Conjunto sintético (≥ 60 base, ciego ≥ 30 con ids fijados) y generador de degradaciones | `ai` | `qa` | REQ-013-04, 05, 06, 07 | T2 |
| T4 | Obtención de imagen, OCR offline y adaptador de líneas | `ai` | `qa` | REQ-013-05, 09, 13, 14, 23 | T3 |
| T5 | Métricas: exactitud, error silencioso, intervalos por documento, calibración, procedencia campo→palabras, salidas sin texto | `ai` | `qa` + `security` | REQ-013-10, 11, 15, 18, 24, 25, 28, 29 | T4 |
| T6 | Medición de recursos: tiempo, memoria, tamaño trazado en copia desechable, opción B | `ai` | `qa` | REQ-013-01, 08, 12, 13 | T4 |
| T7 | Ejecución completa `npm run study:ocr` con red cerrada; **única pasada sobre el ciego** | `ai` | `qa` | REQ-013-08, 09, 17, 27 | T5, T6, T1 |
| T8 | Informe `docs/qa/` con tabla U1–U8 y limitaciones | `architect` | `qa` | REQ-013-19, 24, 25 | T7 |
| T9 | ADR-0017 «Propuesto», journal y `MEMORY.md` | `architect` | `security` | REQ-013-03, 16, 20, 21, 27 | T8 |
| T10 | Comprobación de trazabilidad REQ → evidencia y cierre del PR (sin re-revisar lo ya revisado) | `qa` | `security` | Todos | T9 |

> `architect` (T1, T8, T9) no escribe código de producción ni script alguno; solo documentos y lectura. Quien revisa nunca coincide con quien ejecuta en la misma tarea. **T10 (N8, mitigado, no resuelto del todo):** `qa` ya revisó T1, T3, T4, T6, T7 y T8; para no revisar sus propias revisiones, T10 se limita a la matriz REQ → evidencia, a repetir los comandos de CI sobre el estado final y a comprobar el diff; no vuelve a aprobar tareas ya revisadas, y su revisor es `security`. Si Vidal quiere independencia total en el cierre, hace falta una segunda instancia de `qa` o un revisor humano: queda como decisión suya.

---

### T1 · Verificar Unknown (Fase 0)
- **Agente:** `architect` (lectura). **Revisor:** `qa`.
- **Qué:** (a) memoria y timeout de Vercel Hobby, por documentación y, con OK de Vidal (G1), `vercel inspect <url> --json` sobre un despliegue **ya existente** o el panel; (b) leer el código de la bandeja y `doubtfulFields`/`auto_approvable` para responder qué pasa con un documento cuyos campos están a 0,79 y con reglas `ok`; (c) licencia de los traineddata originales.
- **Hecho cuando:** tres respuestas con etiqueta Verified o Unknown justificado, cada una con archivo:línea o URL/comando; U5 y U6 con el valor verificado o declarados como fracción. Sin despliegues ni cambios de ajustes.
- **Evidencia:** sección de verificación en el informe de la tarea.

### T2 · Andamiaje aislado (Fase 1)
- **Agente:** `ai` (ámbito ampliado, D9). **Revisores:** `security` (cadena de suministro) y `qa` (CI).
- **Qué:** rama `spike/013-ocr-tesseract`; `scripts/ocr-study/` con `package.json` y lockfile propios, versiones exactas (`tesseract.js` 7.0.0, `tesseract.js-core` 7.0.0, `@napi-rs/canvas`, traineddata), `npm ci --ignore-scripts`; scripts raíz `study:ocr:setup` y `study:ocr`; un elemento en `exclude` de `tsconfig.json`, uno en los ignores de `eslint.config.mjs` y dos scripts en `package.json` raíz (cuatro líneas, solo con la ampliación de D9; **sin `.dockerignore`**); vitest propio con el alias `@`, y `study:ocr:setup` comprueba que hay `npm ci` raíz (el estudio importa `local.ts` y `evaluate.ts`). Primero, un test que falla (p. ej. el manifiesto de versiones exactas y de hashes).
- **Hecho cuando:** con el directorio presente, `npm ci && npm run lint && npm run typecheck && npm test && npm run build` pasan en la raíz; `npm --prefix scripts/ocr-study test` pasa; el job `worker-image` de CI en verde; el diff solo toca lo permitido por REQ-013-01 (cuatro líneas en tres ficheros de la raíz); `git diff` no cambia dependencias raíz.
- **Evidencia:** salida de los comandos y diff.

### T3 · Conjunto sintético y generador (Fase 1)
- **Agente:** `ai`. **Revisor:** `qa`.
- **Qué:** plantillas sintéticas (≥ 60 documentos base: ≥ 30 de desarrollo y ≥ 30 ciegos, ≥ 3 familias tipográficas, DE/EN/FR y ≥ 4 en IT repartidos 2/2 entre desarrollo y ciego, 1 familia tipográfica o maquetación reservada al ciego, IVA mixto si Spec 010 lo define), verdad esperada en `scripts/ocr-study/fixtures/`, manifiesto con hashes **y los ids del ciego commiteados antes de cualquier OCR** (N7); el script rechaza esos ids salvo con `--final`; generador de degradaciones con semilla fija (150/200/300 dpi × limpia, ruido, rotación ±1,5°, JPEG 60, combinada); lista blanca de rutas; borrado de temporales también en error. Tests primero (determinismo, dimensiones, lista blanca, borrado).
- **Hecho cuando:** dos ejecuciones producen los mismos hashes; los ids del ciego están en el manifiesto commiteado; las pruebas pasan; ningún PDF fuera de los dos directorios permitidos; `tests/eval/cases.json` intacto.
- **Evidencia:** manifiesto, hashes, salida de pruebas.

### T4 · Imagen, OCR offline y adaptador (Fase 2)
- **Agente:** `ai`. **Revisor:** `qa`.
- **Qué:** vía base de imagen embebida (sin canvas, con el `maxImageSize` vigente de 011: 150 y 200 dpi; 300 dpi da «límite superado», no excepción) y vía de comparación con pdfjs + canvas (aquí sí 300 dpi, con límite elevado solo de estudio); OCR con `langPath`/`corePath`/`workerPath` locales (modelos `best_int` y por defecto; `deu+eng`, `fra+eng`, `ita+eng`, `eng`); adaptador `lines.ts` que reconstruye líneas desde palabras con bbox (reglas documentadas); capa 1 (texto) y capa 2 (`extractFromLines` en solo lectura) separadas. Tests primero (adaptador con palabras sintéticas, ejecución con red cerrada).
- **Hecho cuando:** corre sin red en contenedor `--network none`; el adaptador tiene pruebas; el informe de la tarea atribuye errores a OCR o a extracción; ninguna importación modifica `lib/`.
- **Evidencia:** salida con red cerrada, pruebas del adaptador.

### T5 · Métricas y estadística (Fase 2)
- **Agente:** `ai`. **Revisores:** `qa` (estadística) y `security` (salidas sin texto).
- **Qué:** reutilizar `tests/eval/evaluate.ts` sin modificarlo; error silencioso contra `lib/validation/`; intervalos de Wilson y regla de tres; campos clave y denominadores (REQ-013-25); calibración y mapeo de confianza con tope 0,79 sobre el subconjunto de desarrollo (el ciego solo en T7); procedencia línea → palabras y casado valor → palabras (REQ-013-29), peligroso-OCR con confianza cruda, intervalos de Wilson (U1/U2 por documento; U3/U4 por (documento, campo); base y mala nunca mezcladas en un n); normalización de fechas e importes al casar y derivados a 0,3 fuera de la curva; test de que ningún valor reconocido aparece en stdout/stderr ni en ficheros de salida. Tests primero.
- **Hecho cuando:** las pruebas de cálculo pasan con casos conocidos; cada tabla lleva n y denominador; celdas con n < 30 documentos marcadas «indicativa»; el mapeo se aplica después de `extractFromLines`; salidas sin texto OCR (test verde).
- **Evidencia:** pruebas y muestra de salida con marcadores ausentes.

### T6 · Medición de recursos (Fase 2)
- **Agente:** `ai`. **Revisor:** `qa`.
- **Qué:** p50/p95 sobre ≥ 30 documentos distintos, arranque, imagen, OCR; RSS pico; emulación de memoria con `docker run --memory`; **tamaño total trazado con `next build` real en una copia desechable que no se empuja (línea base sin OCR y con OCR; U7 sobre el total)**; límite de imagen de Spec 011 (`maxImageSize`); opción B con Tesseract nativo en contenedor local si se puede instalar sin servicios de pago; si no, B queda Unknown. Declarar que la emulación no reproduce Fluid compute.
- **Hecho cuando:** datos crudos JSON archivados; cada cifra con comando; limitaciones escritas; sin despliegue alguno; la copia desechable queda fuera del PR y anotada en el informe.
- **Evidencia:** JSON de métricas y comandos.

### T7 · Ejecución completa (Fase 3)
- **Agente:** `ai`. **Revisor:** `qa`.
- **Qué:** `npm run study:ocr` completo, de principio a fin, con red cerrada y semilla fija, una máquina limpia; registrar entorno, versiones, hashes de modelos y variante WASM (y SIMD/no-SIMD si procede).
- **Hecho cuando:** las métricas del ciego se calculan **una sola vez** aquí (`--final`); un único comando reproduce las tablas; segunda ejecución con el mismo resultado de aciertos; sin imágenes ni texto en disco.
- **Evidencia:** logs de ejecución y datos crudos.

### T8 · Informe (Fase 3)
- **Agente:** `architect`. **Revisor:** `qa`.
- **Qué:** `docs/qa/AAAA-MM-DD-estudio-ocr.md` con REQ-013-19: matriz, tablas con n e intervalos, error silencioso, tiempos, memoria, tamaños, veredicto por opción de U1–U8, limitaciones, etiquetas.
- **Hecho cuando:** ninguna cifra sin comando o fichero; ninguna cifra reformulada respecto a los datos crudos; limitaciones y Unknown explícitos.
- **Evidencia:** el propio informe y la revisión de `qa`.

### T9 · ADR-0017, journal y MEMORY (Fase 3)
- **Agente:** `architect` (docs-keeper). **Revisor:** `security`.
- **Qué:** `docs/adr/0017-ocr-local-tesseract.md` «Propuesto» con go / go condicionado / no-go según la regla de decisión, alternativas descartadas, consecuencias, coste estimado, spec posterior necesaria, prohibición de descarga en caliente (REQ-013-27), aviso de migración aditiva futura (REQ-013-16), oportunidades con Specs 010 y 011; entrada en `docs/journal/`; `MEMORY.md`; comprueba REQ-013-03 (cierre sin tocar producción si no hay go) y deja escrito que un adaptador de producción habría que volver a medirlo (REQ-013-23).
- **Hecho cuando:** el ADR no autoriza implementar; el estado es «Propuesto»; enlaza el informe y el comando de reproducción; el journal y `MEMORY.md` reflejan el estado real.
- **Evidencia:** los tres documentos.

### T10 · Trazabilidad y cierre (Fase 3)
- **Agente:** `qa`. **Revisor:** `security`.
- **Qué:** matriz REQ → evidencia contra los CA de todos los REQ (no vuelve a revisar el código ni los informes que ya revisó `qa`); repetir los comandos de CI raíz; verificar que el diff no toca producción; revisar que el PR cuenta con CI en verde. **No hace merge.**
- **Hecho cuando:** tabla REQ → evidencia completa, hallazgos clasificados, PR listo y a la espera de la orden de Vidal.
- **Evidencia:** matriz de trazabilidad; revisión de `security`. **Etiqueta obligatoria en el informe de T10: «revisión parcialmente independiente»** (`qa` ya revisó otras tareas y `security` revisó T2, T5 y T9; ver nota bajo la tabla). Vidal decide si la acepta.

---
© 2026 VIDAL ECOSYSTEM.
