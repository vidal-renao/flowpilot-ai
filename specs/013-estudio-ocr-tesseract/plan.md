# Plan · Spec 013 · Estudio de OCR local con Tesseract

- **Estado:** Borrador revisado (2.ª revisión), pendiente de aprobación de Vidal junto con `spec.md` (D1–D9; en especial D3 y D9). No se ejecuta nada hasta entonces.
- **Agente:** `architect`. **Fecha:** 2026-12-18.
- **Alcance del plan:** **solo el estudio y el ADR-0017 «Propuesto»**. Ningún código de OCR en producción, ningún cambio en `app/`, `lib/`, `supabase/`, `next.config.ts` ni `vercel.json`, ninguna migración, ningún despliegue. Implementar OCR requiere un OK expreso aparte de Vidal y una spec posterior.

## 1. Premisas
- Cero coste: todo corre en local; sin servicios de pago ni VPS (constitución §1.2).
- Datos solo sintéticos (ADR-0014); medición sin red (REQ-013-09); nada de texto reconocido en salidas (REQ-013-18/28).
- Rama `spike/013-ocr-tesseract` (convención `AGENTS.md`: ramas `feat/`, `fix/`, `chore/`; esta es la excepción de la spec, D2). PR con CI raíz en verde; revisión independiente; **sin merge ni despliegue sin orden de Vidal**.
- Un agente por tarea; el revisor nunca es quien ejecuta. «Revisión propia» (autocomprobación del ejecutor) y «revisión independiente» se distinguen en cada informe de tarea.
- Ámbito de `scripts/ocr-study/`: ampliación puntual al agente `ai`, por nombre, a `scripts/ocr-study/**` y a cuatro líneas en `tsconfig.json`, `eslint.config.mjs` y `package.json` raíz, solo si Vidal aprueba D9; si no, se pide otro reparto antes de T2 y T2 no toca esos ficheros.

## 2. Estructura en fases
| Fase | Tareas | Objetivo | Puerta de salida |
|---|---|---|---|
| **0 · Verificar** | T1 | Cerrar los Unknown que condicionan los umbrales (Vercel, bandeja, licencias) | Resultados con etiqueta Verified/Unknown; OK de Vidal para `vercel inspect` |
| **1 · Andamiaje y datos** | T2, T3 | Estudio aislado y conjunto sintético reproducible | `npm run lint/typecheck/test/build` raíz en verde; pruebas del estudio en verde |
| **2 · Instrumentos** | T4, T5, T6 | OCR offline, adaptador, métricas, estadística, recursos | Pruebas del estudio en verde; revisión independiente sin bloqueantes |
| **3 · Medir y decidir** | T7, T8, T9, T10 | Ejecución completa, informe, ADR-0017, revisión final | **Puerta final: Vidal decide** (aceptar/rechazar ADR-0017) |

Orden y dependencias: `T1 → (T2 → T3 → T4) → (T5 ∥ T6) → T7 → T8 → T9 → T10`. T1 puede ir en paralelo con T2/T3 salvo la parte que necesita OK de Vidal.

## 3. Puertas y decisiones humanas
| Puerta | Cuándo | Qué decide Vidal |
|---|---|---|
| G0 | Antes de T1 | Aprobar spec y plan; responder D1–D9; congelar U1–U8 (REQ-013-24) |
| G1 | Dentro de T1 | OK para `vercel inspect` de un despliegue existente (solo lectura) |
| G2 | Tras T10 | Aceptar o rechazar el ADR-0017 (go / go condicionado / no-go) y, solo si hay go, pedir una spec de implementación. Merge del PR del estudio: orden expresa |

## 4. Cómo se cumple cada decisión de la spec
- **D2 (aislamiento):** T2 añade `scripts/ocr-study/` con `package.json`, lockfile y vitest propios, `npm ci --ignore-scripts`, y exactamente cuatro líneas en tres ficheros de la raíz: `exclude` en `tsconfig.json`, ignore en `eslint.config.mjs` y dos scripts en `package.json` (REQ-013-01/02/22). **Sin `.dockerignore`** (el Dockerfile del worker copia rutas explícitas). Evidencia: CI raíz y job `worker-image` en verde. El `next build` del trazado (T6) va en una **copia desechable que no se empuja** (REQ-013-01/12).
- **D3 (umbrales):** congelados en G0; conjunto ≥ 60 documentos base (≥ 30 de desarrollo, ≥ 30 ciegos); los ids del ciego se commitean en T3 antes de cualquier OCR y sus métricas se calculan **una sola vez, en T7**; intervalos por documento; U1–U4 son umbrales de alarma, no pruebas (T5, T7, T8).
- **D4 (confianza):** el estudio valida el tope 0,79 con calibración real (T5); nada de aprobación automática.
- **D5 (Vercel):** solo lectura; `next build` real en rama aislada para medir el tamaño trazado (T6); memoria emulada con `docker run --memory`.

## 5. Evidencia final esperada
- `docs/qa/AAAA-MM-DD-estudio-ocr.md` (informe, REQ-013-19) con datos crudos sin texto OCR.
- `docs/adr/0017-ocr-local-tesseract.md` «Propuesto» (REQ-013-20/21/27).
- Entrada en `docs/journal/AAAA-MM-DD.md` y `MEMORY.md` actualizado.
- Registro de las revisiones independientes (quién ejecutó, quién revisó, hallazgos).

## 6. Riesgos del plan
| # | Riesgo | Respuesta |
|---|---|---|
| P1 | Tesseract nativo (opción B) no instalable en el entorno del estudio sin red | T6 lo intenta en contenedor local; si no se puede, B queda **Unknown** y el ADR lo dice; no se inventan cifras |
| P2 | `vercel inspect` no autorizado | U5/U6 siguen como fracción; el ADR queda «go condicionado a verificar límites» o no-go |
| P3 | Los traineddata no se obtienen con el proxy del entorno (el QA no pudo bajarlos del CDN) | Se obtienen por los paquetes npm `@tesseract.js-data/*` y se verifica su hash; si falla, tarea bloqueada y se informa |
| P4 | La generación de 900 imágenes y el OCR tardan en CPU modesta | El script admite ejecución por tandas con reanudación; el informe registra la máquina |
| P5 | Sesgo hacia el sí por conjunto sintético | Subconjunto ciego, intervalos, limitación declarada; Vidal decide con el dato |
| P6 | El ADR se lee como autorización de implementar | El ADR lo prohíbe expresamente hasta el OK de Vidal |

## 7. Qué no hace este plan
Integrar OCR; migraciones; tocar `localProvider`, el worker o n8n; desplegar o probar en Vercel real; medir un servidor remoto; usar documentos reales; decidir cómo se combina con el QR de Spec 011.

---
© 2026 VIDAL ECOSYSTEM.
