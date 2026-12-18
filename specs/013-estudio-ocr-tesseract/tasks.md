# Tareas · Spec 013 · Estudio de OCR local con Tesseract

- **Estado:** Borrador, pendiente de aprobación de Vidal. **10 tareas** (máximo permitido). Ninguna toca producción.
- **Reglas:** un agente ejecuta y **otro distinto revisa** (revisión independiente); cada tarea sigue TDD cuando produce código (test que falla → código → verde → refactor); cada tarea deja un informe con etiquetas Verified/Implemented/Proposed/Pending/Unknown y distingue «revisión propia» de «revisión independiente».
- **Ámbito:** la ejecución por `ai` en `scripts/ocr-study/**` depende de D9 (ampliación explícita y puntual); sin ella, se pide reparto antes de T2.

| ID | Tarea | Ejecuta | Revisa (independiente) | Requisitos | Depende de |
|---|---|---|---|---|---|
| T1 | Verificar Unknown: límites de Vercel, bandeja con campos a 0,79, licencias de modelos | `architect` | `qa` | REQ-013-26, 16; R1, R8, R11 | G0 |
| T2 | Andamiaje aislado de `scripts/ocr-study/` y exclusiones de CI | `ai` | `security` + `qa` | REQ-013-01, 02, 22 | G0 |
| T3 | Conjunto sintético y generador de degradaciones | `ai` | `qa` | REQ-013-04, 05, 06, 07 | T2 |
| T4 | Obtención de imagen, OCR offline y adaptador de líneas | `ai` | `qa` | REQ-013-05, 09, 13, 14, 23 | T3 |
| T5 | Métricas: exactitud, error silencioso, intervalos, calibración, salidas sin texto | `ai` | `qa` + `security` | REQ-013-10, 11, 15, 18, 24, 25, 28 | T4 |
| T6 | Medición de recursos: tiempo, memoria, tamaño trazado, opción B | `ai` | `qa` | REQ-013-08, 12 | T4 |
| T7 | Ejecución completa `npm run study:ocr` con red cerrada | `ai` | `qa` | REQ-013-08, 09, 17, 27 | T5, T6, T1 |
| T8 | Informe `docs/qa/` con tabla U1–U8 y limitaciones | `architect` | `qa` | REQ-013-19, 24, 25 | T7 |
| T9 | ADR-0017 «Propuesto», journal y `MEMORY.md` | `architect` | `security` | REQ-013-16, 20, 21, 27 | T8 |
| T10 | Revisión independiente integral y cierre del PR | `qa` | `security` | Todos | T9 |

> `architect` (T1, T8, T9) no escribe código de producción ni script alguno; solo documentos y lectura. `qa` (T10) no ejecutó ninguna tarea de código anterior como autor, por lo que puede revisar el conjunto; en T10 el revisor es `security`. Quien revisa nunca coincide con quien ejecuta en la misma tarea.

---

### T1 · Verificar Unknown (Fase 0)
- **Agente:** `architect` (lectura). **Revisor:** `qa`.
- **Qué:** (a) memoria y timeout de Vercel Hobby, por documentación y, con OK de Vidal (G1), `vercel inspect <url> --json` sobre un despliegue **ya existente** o el panel; (b) leer el código de la bandeja y `doubtfulFields`/`auto_approvable` para responder qué pasa con un documento cuyos campos están a 0,79 y con reglas `ok`; (c) licencia de los traineddata originales.
- **Hecho cuando:** tres respuestas con etiqueta Verified o Unknown justificado, cada una con archivo:línea o URL/comando; U5 y U6 con el valor verificado o declarados como fracción. Sin despliegues ni cambios de ajustes.
- **Evidencia:** sección de verificación en el informe de la tarea.

### T2 · Andamiaje aislado (Fase 1)
- **Agente:** `ai` (ámbito ampliado, D9). **Revisores:** `security` (cadena de suministro) y `qa` (CI).
- **Qué:** rama `spike/013-ocr-tesseract`; `scripts/ocr-study/` con `package.json` y lockfile propios, versiones exactas (`tesseract.js` 7.0.0, `tesseract.js-core` 7.0.0, `@napi-rs/canvas`, traineddata), `npm ci --ignore-scripts`; scripts raíz `study:ocr:setup` y `study:ocr`; `exclude` en `tsconfig.json`, ignore en `eslint.config.mjs`, `.dockerignore` con `scripts/ocr-study/node_modules`; vitest propio. Primero, un test que falla (p. ej. el manifiesto de versiones exactas y de hashes).
- **Hecho cuando:** con el directorio presente, `npm ci && npm run lint && npm run typecheck && npm test && npm run build` pasan en la raíz; `npm --prefix scripts/ocr-study test` pasa; el job `worker-image` de CI en verde; el diff solo toca lo permitido por REQ-013-01; `git diff` no cambia dependencias raíz.
- **Evidencia:** salida de los comandos y diff.

### T3 · Conjunto sintético y generador (Fase 1)
- **Agente:** `ai`. **Revisor:** `qa`.
- **Qué:** plantillas sintéticas (≥ 30 documentos base, ≥ 3 familias tipográficas, DE/EN/FR y ≥ 4 en IT, IVA mixto si Spec 010 lo define), verdad esperada en `scripts/ocr-study/fixtures/`, manifiesto con hashes, subconjunto ciego ≥ 10; generador de degradaciones con semilla fija (150/200/300 dpi × limpia, ruido, rotación ±1,5°, JPEG 60, combinada); lista blanca de rutas; borrado de temporales también en error. Tests primero (determinismo, dimensiones, lista blanca, borrado).
- **Hecho cuando:** dos ejecuciones producen los mismos hashes; las pruebas pasan; ningún PDF fuera de los dos directorios permitidos; `tests/eval/cases.json` intacto.
- **Evidencia:** manifiesto, hashes, salida de pruebas.

### T4 · Imagen, OCR offline y adaptador (Fase 2)
- **Agente:** `ai`. **Revisor:** `qa`.
- **Qué:** vía base de imagen embebida (sin canvas) y vía de comparación con pdfjs + canvas; OCR con `langPath`/`corePath`/`workerPath` locales (modelos `best_int` y por defecto; `deu+eng`, `fra+eng`, `ita+eng`, `eng`); adaptador `lines.ts` que reconstruye líneas desde palabras con bbox (reglas documentadas); capa 1 (texto) y capa 2 (`extractFromLines` en solo lectura) separadas. Tests primero (adaptador con palabras sintéticas, ejecución con red cerrada).
- **Hecho cuando:** corre sin red en contenedor `--network none`; el adaptador tiene pruebas; el informe de la tarea atribuye errores a OCR o a extracción; ninguna importación modifica `lib/`.
- **Evidencia:** salida con red cerrada, pruebas del adaptador.

### T5 · Métricas y estadística (Fase 2)
- **Agente:** `ai`. **Revisores:** `qa` (estadística) y `security` (salidas sin texto).
- **Qué:** reutilizar `tests/eval/evaluate.ts` sin modificarlo; error silencioso contra `lib/validation/`; intervalos de Wilson y regla de tres; campos clave y denominadores (REQ-013-25); calibración y mapeo de confianza con tope 0,79 sobre el subconjunto ciego; test de que ningún valor reconocido aparece en stdout/stderr ni en ficheros de salida. Tests primero.
- **Hecho cuando:** las pruebas de cálculo pasan con casos conocidos; cada tabla lleva n y denominador; celdas con n < 30 marcadas «indicativa»; salidas sin texto OCR (test verde).
- **Evidencia:** pruebas y muestra de salida con marcadores ausentes.

### T6 · Medición de recursos (Fase 2)
- **Agente:** `ai`. **Revisor:** `qa`.
- **Qué:** p50/p95 sobre ≥ 30 documentos distintos, arranque, imagen, OCR; RSS pico; emulación de memoria con `docker run --memory`; **tamaño trazado con `next build` real en la rama aislada**; opción B con Tesseract nativo en contenedor local si se puede instalar sin servicios de pago; si no, B queda Unknown. Declarar que la emulación no reproduce Fluid compute.
- **Hecho cuando:** datos crudos JSON archivados; cada cifra con comando; limitaciones escritas; sin despliegue alguno.
- **Evidencia:** JSON de métricas y comandos.

### T7 · Ejecución completa (Fase 3)
- **Agente:** `ai`. **Revisor:** `qa`.
- **Qué:** `npm run study:ocr` completo, de principio a fin, con red cerrada y semilla fija, una máquina limpia; registrar entorno, versiones, hashes de modelos y variante WASM (y SIMD/no-SIMD si procede).
- **Hecho cuando:** un único comando reproduce las tablas; segunda ejecución con el mismo resultado de aciertos; sin imágenes ni texto en disco.
- **Evidencia:** logs de ejecución y datos crudos.

### T8 · Informe (Fase 3)
- **Agente:** `architect`. **Revisor:** `qa`.
- **Qué:** `docs/qa/AAAA-MM-DD-estudio-ocr.md` con REQ-013-19: matriz, tablas con n e intervalos, error silencioso, tiempos, memoria, tamaños, veredicto por opción de U1–U8, limitaciones, etiquetas.
- **Hecho cuando:** ninguna cifra sin comando o fichero; ninguna cifra reformulada respecto a los datos crudos; limitaciones y Unknown explícitos.
- **Evidencia:** el propio informe y la revisión de `qa`.

### T9 · ADR-0017, journal y MEMORY (Fase 3)
- **Agente:** `architect` (docs-keeper). **Revisor:** `security`.
- **Qué:** `docs/adr/0017-ocr-local-tesseract.md` «Propuesto» con go / go condicionado / no-go según la regla de decisión, alternativas descartadas, consecuencias, coste estimado, spec posterior necesaria, prohibición de descarga en caliente (REQ-013-27), aviso de migración aditiva futura (REQ-013-16), oportunidades con Specs 010 y 011; entrada en `docs/journal/`; `MEMORY.md`.
- **Hecho cuando:** el ADR no autoriza implementar; el estado es «Propuesto»; enlaza el informe y el comando de reproducción; el journal y `MEMORY.md` reflejan el estado real.
- **Evidencia:** los tres documentos.

### T10 · Revisión integral y cierre (Fase 3)
- **Agente:** `qa`. **Revisor:** `security`.
- **Qué:** comprobar contra los CA de todos los REQ; repetir los comandos de CI raíz; verificar que el diff no toca producción; revisar que el PR cuenta con CI en verde. **No hace merge.**
- **Hecho cuando:** tabla REQ → evidencia completa, hallazgos clasificados, PR listo y a la espera de la orden de Vidal.
- **Evidencia:** informe de revisión independiente.

---
© 2026 VIDAL ECOSYSTEM.
