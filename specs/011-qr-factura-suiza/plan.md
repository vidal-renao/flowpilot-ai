# Plan · Spec 011 · QR-factura suiza

Estado: **Borrador, pendiente de aprobación de Vidal** (spec revisada tras QA, D1–D10 y Q1 sin decidir). Sin implementar. Agente: `architect`. Fecha: 2026-12-18.

Dos fases, con menos de 10 tareas cada una (`AGENTS.md`/instrucción de la hoja de ruta). Nada de esto se ejecuta antes de la aprobación; ningún paso despliega, publica ni toca remoto sin la orden de Vidal. Rama de trabajo: `feat/s011-qr-factura-suiza` (una sola; PR con CI en verde; sin merge ni despliegue sin orden de Vidal).

## Pantallas
| Ruta | Cambio | Roles |
|---|---|---|
| `/panel/[id]/revision` | La bandeja muestra las reglas `qr_*` en el resumen (errores y avisos); v1 y v2 | Miembros |
| `/panel/[id]/revision/[docId]` | Reglas `qr_*` con valor del campo y valor del QR; botón «Usar valor del QR» | Ver: miembros. Aplicar: quien puede corregir (D1 de la spec 005) |

Sin pantallas nuevas.

## Base de datos
**Ninguna migración** (D2, Verified por QA: `save_extraction`, RLS forzada de `documents` y la purga ya cubren la clave meta `extracted.qr_bill`). Si Vidal elige la alternativa de columna: tarea `db` extra, y la purga exige su OK por no ser aditiva (spec §8). No hay cambios en Supabase, ni lectura ni escritura remota, en ninguna tarea salvo si se aprueba esa alternativa.

## Código
| Archivo | Contenido | Agente |
|---|---|---|
| `lib/validation/qr-bill/parser.ts`, `schema.ts` | Parser estricto del payload `SPC`/0200, QRR (mod 10 recursivo) y SCOR (mod 97), esquema Zod de `qr_bill` | `validation` |
| `lib/validation/qr-bill/rules.ts`, `lib/validation/schema.ts`, `lib/validation/rules.ts` | Seis reglas `qr_*`, `RULE_CODES` ampliado, esquema v1 + v2, tabla estado × regla | `validation` |
| `lib/server/qr-reader.ts` | pdf.js + `jsqr`: operadores de imagen, límites, estados, precedencia | `api` |
| `lib/server/extraction.ts`, `lib/server/validation.ts`, `lib/server/review.ts`, `lib/review/corrections.ts` | Llamada al lector tras el proveedor; guardar `qr_bill`; leerlo siempre de `extracted`; `META_KEYS` | `api` |
| `app/(app)/panel/[id]/revision/**`, `messages/{de,en,es}.json` | Pantalla y textos; acción «Usar valor del QR» (Server Action que lee en servidor) | `ui` (acción: `api`) |
| `scripts/build-eval-fixtures.mts`, `tests/eval/**` | Generador de QR-facturas sintéticas y casos | `qa` (nota: `scripts/` no figura en ningún ámbito de `AGENTS.md`) |
| `package.json` | `jsqr` (producción); `qrcode` (solo desarrollo, D8) | `api` / `qa` |

## Validación
| Nivel | Qué cubre |
|---|---|
| Unidad | Parser (tabla de casos, QRR/SCOR, bytes, charset), reglas, tabla estado × regla (36 combinaciones), precedencia, `META_KEYS` sincronizados, opciones de `getDocument` existentes |
| Lector con fixtures | Formatos de imagen (1 bit, `ImageMask`, en línea, RGB, RGBA), vectorial, candidatos omitidos, PDFs bomba (< 1 s, pico de memoria), sin red |
| Integración | `runExtraction` con lector inyectado; `simulated` = `skipped`; recálculo tras corregir con `reviewed` existente mantiene el `fail` |
| RLS | Lectura de `extracted->qr_bill` por miembro y por otro espacio; purga |
| UI | Mensajes DE/EN/ES, pantallas con v1 y v2, teclado, 1280 y 360 px |
| E2E | Subir PDF con QR discrepante → ver aviso → «Usar valor del QR» → aprobar con motivo |
| Aceptación (Pending, Vidal) | Con facturas sintéticas en el PC de Vidal y en un Preview, con su permiso |

## Orden y dependencias
T1 y T2 (paso A) son **puertas**: sin ellas no se congelan los tests del parser ni el presupuesto del lector. T3 puede empezar tras T1; T4 y T6 tras T1 y T3; T5 tras T4; T7 tras T4, T5 y T6; T8 tras T5 y T7. Fase 2 tras Fase 1 completa.

## Permisos que necesita de Vidal (nada se hace sin ellos)
1. Aportar la guía SIX vigente (o permitir `www.six-group.com` en la red de la sesión) para T1.
2. Autorizar T2 (lectura de límites del proyecto Vercel con `vercel inspect --json` o la integración de Vercel; sin cambios) y T10 (despliegue Preview de la rama con el lector; coste cero, Hobby).
3. Decidir D1–D10 y Q1.

## Riesgos del plan
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| P1 | Los límites reales de Hobby no caben con A1 | Unknown | T2/T10; plan B = spec aparte (opción C o A3/A4) |
| P2 | T1 cambia el parser (charset, `0.00`, `K`) | Proposed | Los tests de T4 se escriben tras T1 |
| P3 | `scripts/` sin agente en `AGENTS.md` | Proposed | Se asigna a `qa`; Vidal puede reasignar |

## Cierre
Entrada en `docs/journal/AAAA-MM-DD.md`, `MEMORY.md`, ADR-0005 (una línea) y enmienda de ADR-0010 si D6 = sí (T13); evidencias en `docs/qa/` (T11).

---
© 2026 VIDAL ECOSYSTEM.
