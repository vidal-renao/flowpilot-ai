# Plan · Spec 011 · QR-factura suiza

Estado: **Borrador revisado (3.ª pasada), pendiente de aprobación de Vidal** (spec revisada tras `qa-especificacion.md`, `qa-cierres.md` y `qa-tercera-pasada.md`; D1–D14 y Q1 sin decidir). Sin implementar. Agente: `architect`. Fecha: 2026-12-18.

Dos fases, con menos de 10 tareas cada una (`AGENTS.md`/instrucción de la hoja de ruta). Nada de esto se ejecuta antes de la aprobación; ningún paso despliega, publica ni toca remoto sin la orden de Vidal. Rama de trabajo: `feat/s011-qr-factura-suiza` (una sola; PR con CI en verde; sin merge ni despliegue sin orden de Vidal).

## Pantallas
| Ruta | Cambio | Roles |
|---|---|---|
| `/panel/[id]/revision` | La bandeja muestra las reglas `qr_*` en el resumen (errores y avisos); todas las versiones del esquema (v1, v2, v3) | Miembros |
| `/panel/[id]/revision/[docId]` | Reglas `qr_*` con valor del campo y valor del QR; botón «Usar valor del QR» | Ver: miembros. Aplicar: quien puede corregir (D1 de la spec 005) |

Sin pantallas nuevas.

## Base de datos
**Ninguna migración** (D2, Verified por QA: `save_extraction`, RLS forzada de `documents` y la purga ya cubren la clave meta `extracted.qr_bill`). Si Vidal elige la alternativa de columna: tarea `db` extra, y la purga exige su OK por no ser aditiva (spec §8). No hay cambios en Supabase, ni lectura ni escritura remota, en ninguna tarea salvo si se aprueba esa alternativa.

## Código
| Archivo | Contenido | Agente |
|---|---|---|
| `lib/validation/qr-bill/parser.ts`, `schema.ts` | Parser estricto del payload `SPC`/0200, QRR (mod 10 recursivo) y SCOR (mod 97), esquema Zod de `qr_bill` | `validation` |
| `lib/validation/qr-bill/rules.ts`, `lib/validation/schema.ts`, `lib/validation/rules.ts` | Seis reglas `qr_*`, `RULE_CODES` ampliado, lectura de esquema por versión (D13: depende del orden con la spec 010), tabla estado × regla (7 × 6) | `validation` |
| `lib/server/qr-reader.ts` | prefiltro `pdf-lib` (D14: dimensiones de imagen y tope de bytes inflados), pdf.js + `jsqr`: operadores de imagen, reescalado (`not_decoded`), límites, estados, precedencia; aislamiento en `worker_threads` si D11 lo confirma; en el intento ≥ 2 solo se salta si `ai_calls` registra que un intento anterior lo ejecutó | `api` |
| `lib/server/extraction.ts`, `lib/server/validation.ts`, `lib/server/review.ts`, `lib/review/corrections.ts` | Llamada al lector tras el proveedor; guardar `qr_bill`; leerlo siempre de `extracted`; `META_KEYS` | `api` |
| `app/(app)/panel/[id]/revision/**`, `messages/{de,en,es}.json` | Pantalla y textos; acción «Usar valor del QR» (Server Action que lee en servidor) | `ui` (acción: `api`) |
| `scripts/build-eval-fixtures.mts`, `tests/eval/**` | Generador de QR-facturas sintéticas y casos | `qa` (nota: `scripts/` no figura en ningún ámbito de `AGENTS.md`) |
| `package.json` (+ `pdf-lib` y `jsqr`, producción; D14) | `jsqr` (producción); `qrcode` (solo desarrollo, D8) | `api` / `qa` |

## Validación
| Nivel | Qué cubre |
|---|---|
| Unidad | Parser (tabla de casos, QRR/SCOR, bytes, charset), reglas, tabla estado × regla (42 combinaciones: 7 estados × 6 reglas), precedencia, `META_KEYS` sincronizados, opciones de `getDocument` existentes |
| Lector con fixtures | Formatos de imagen (1 bit, `ImageMask`, en línea, RGB, RGBA), vectorial, candidatos omitidos, PDFs bomba (< 1 s, pico de memoria), sin red |
| Integración | `runExtraction` con lector inyectado; `simulated` = `skipped`; recálculo tras corregir con `reviewed` existente mantiene el `fail` |
| RLS | Lectura de `extracted->qr_bill` por miembro y por otro espacio; purga |
| UI | Mensajes DE/EN/ES, pantallas con v1, v2 y v3, y estado derivado «no evaluada», teclado, 1280 y 360 px |
| E2E | Subir PDF con QR discrepante → ver aviso → «Usar valor del QR» → aprobar con motivo |
| Aceptación (Pending, Vidal) | Con facturas sintéticas en el PC de Vidal y en un Preview, con su permiso |

## Orden y dependencias
T1 y T2 (paso A) son **puertas**: sin ellas no se congelan los tests del parser ni el presupuesto del lector. T3 puede empezar tras T1; T4 y T6 tras T1 y T3; T5 tras T4; T7 tras T4, T5 y T6; T8 tras T5 y T7. Fase 2 tras Fase 1 completa.

## Permisos que necesita de Vidal (nada se hace sin ellos)
1. Aportar la guía SIX vigente (o permitir `www.six-group.com` en la red de la sesión) para T1.
2. Autorizar T2 (lectura de límites del proyecto Vercel con `vercel inspect --json`; sin cambios) y T10 (despliegue **Preview** de la rama con el lector; coste cero, Hobby). T10 **solo usa PDFs sintéticos** y **no escribe en el Supabase compartido** (la base de Zúrich es compartida con apps de clientes en producción, constitución §3): se ejecuta con un arnés que invoca el lector sin base ni Storage, o con un entorno desechable; qué variables de entorno lleva el Preview lo fija Vidal antes de desplegar.
3. Decidir D1–D14 y Q1 (D14: `pdf-lib` como dependencia de producción, Propuesta).

## Ámbitos fuera de `AGENTS.md` (se señalan, no se deciden)
Vidal reasigna o acepta cada excepción antes de empezar:
| Archivo o carpeta | Tarea | Situación en `AGENTS.md` | Asignación provisional |
|---|---|---|---|
| `scripts/build-eval-fixtures.mts` | T3 | Sin ámbito | `qa` |
| `package.json`, `package-lock.json` | T3, T6 | Sin ámbito | `qa` (`qrcode`), `api` (`jsqr`, `pdf-lib` si D14 = sí) |
| `next.config.ts` | T6 (si hace falta) | Sin ámbito | `api` |
| `lib/review/corrections.ts` | T7 | Sin ámbito | `api` |
| `messages/{de,en,es}.json` | T8 | Sin ámbito | `ui` |
| `docs/qa/` | T2, T10, T11 | Sin ámbito (`security` tiene `docs/SECURITY.md`) | quien produce la evidencia |
| Server Action en `app/(app)/**` | T7 | `app/(app)/**` es de `ui` | `api` escribe la acción, `ui` el botón |
| `tests/validation/*`, `tests/unit/*`, `tests/e2e/stub/*` | T4, T5, T6, T7, T8 | `tests/**` es de `qa` | cada implementador escribe los tests de su tarea (TDD); `qa` los revisa |
| `tests/rls/*` | T9 | Ámbito de `db` | `db` |

## Riesgos del plan
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| P1 | Los límites reales de Hobby no caben con A1 | Unknown | T2/T10; plan B = spec aparte (opción C o A3/A4) |
| P2 | T1 cambia el parser (charset, `0.00`, `K`) | Proposed | Los tests de T4 se escriben tras T1 |
| P3 | Varias carpetas sin agente en `AGENTS.md` (tabla de arriba) | Proposed | Asignación provisional; Vidal reasigna |
| P4 | La spec 010 y esta comparten el esquema de validación (D13) | Pending | Decisión de coordinación de Vidal antes de T5 |
| P5 | Sin aislamiento (D11) el pico de memoria de `getOperatorList` no se acota | Unknown | T2/T10; si no, Vidal acepta el riesgo R12 o se aplica el plan B |

## Cierre
Entrada en `docs/journal/AAAA-MM-DD.md`, `MEMORY.md`, ADR-0005 (una línea) y enmienda de ADR-0010 si D6 = sí (T13); evidencias en `docs/qa/` (T11).

---
© 2026 VIDAL ECOSYSTEM.
