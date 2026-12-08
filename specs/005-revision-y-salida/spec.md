# Spec 005 · B5 · Revisión y salida

- **Estado:** Aprobada por Vidal el 2026-11-09, con las recomendaciones D1–D7 (ADR-0011). Sin implementar.
- **Agente:** `architect`. **Fecha:** 2026-11-09.
- **Viene de:** Spec 001, bloque B5 e historias 5–7. ADR-0004, ADR-0008, ADR-0010; constitución §4.

## Objetivo
Cerrar el ciclo de la fase 1: una persona ve el PDF junto a los campos, corrige, aprueba o rechaza, y descarga en CSV lo aprobado. El propietario ve cada ejecución con sus pasos y puede reintentar las fallidas. Toda decisión queda en `audit_log`.

## Alcance
| Entra | No entra |
|---|---|
| Bandeja de revisión con PDF y campos lado a lado | Aprobación automática (D3) |
| Corregir campos, aprobar y rechazar, con auditoría | HubSpot, pain.001 (fase 2) |
| Reglas de B4 recalculadas tras corregir | Purga por retención (pendiente S6) |
| Panel de ejecuciones con pasos y «Reintentar» | Métricas y alertas en Grafana (fase 2) |
| Export CSV de lo aprobado (ADR-0004) | Traducción DE/EN (D7) |
| Migración 0010: datos revisados, decisiones y exportaciones | Edición de líneas de factura (D4) |

## Requisitos

### Bandeja
**REQ-B5-01.** THE bandeja SHALL listar los documentos en `revision` del espacio, con proveedor, número, total, confianza y un resumen de reglas: errores, avisos o «Listo para aprobar».
- CA: un miembro de otro espacio no ve nada (RLS).

**REQ-B5-02.** WHEN alguien abre un documento, THE app SHALL mostrar el PDF junto a los campos, marcando los dudosos y cada regla que no esté en `ok` con su motivo en lenguaje claro.
- CA: `iban_changed` dice «El IBAN es distinto del de la última factura de este proveedor. Confírmalo con el proveedor antes de aprobar» (S7).
- CA: un borrador del simulado lleva el aviso visible «Datos simulados».

**REQ-B5-03.** WHERE el rol lo permite (D1), THE app SHALL dejar corregir los campos de cabecera; los cambios se guardan en `reviewed`, sin tocar el borrador de la IA.
- CA: tras corregir, las reglas de B4 se recalculan en el servidor con los mismos datos de contexto.

**REQ-B5-04.** THE app SHALL dejar aprobar solo si no hay ningún `fail`, salvo que quien aprueba marque cada `fail` como confirmado con un motivo (D2). Desde el 2026-12-08 el motivo es de una lista fija y queda en `audit_log` (enmienda de ADR-0011).
- CA: aprobar con un `duplicate` sin confirmar falla en el servidor, no solo en la interfaz.

**REQ-B5-05.** WHEN alguien rechaza, THE app SHALL exigir un motivo de una lista fija.
- CA: el documento pasa a `rechazado` y deja de contar para el cambio de IBAN (ADR-0010).

**REQ-B5-06.** THE decisiones SHALL registrarse en `audit_log` con quién, cuándo, qué campos cambió y qué reglas confirmó; nunca los valores.

**REQ-B5-07.** IF otra persona decidió sobre el documento mientras estaba abierto, THEN THE app SHALL rechazar la decisión y pedir recargar.
- CA: dos aprobaciones simultáneas: solo una gana.

### Ejecuciones
**REQ-B5-08.** THE panel SHALL listar las ejecuciones del espacio con estado, intentos, pasos, duración y código de error.
- CA: los miembros lo ven; solo el propietario reintenta (D5).

**REQ-B5-09.** WHEN el propietario pulsa «Reintentar» en una ejecución `fallido`, THE app SHALL devolverla a la cola con los intentos a cero y registrarlo en `audit_log`.
- CA: el worker la recoge y recorre el workflow A; una ejecución que no está en `fallido` no se reintenta.

### Salida
**REQ-B5-10.** WHEN alguien con permiso descarga el CSV, THE app SHALL generar en el servidor un archivo con los documentos aprobados según ADR-0004: UTF-8 con BOM, separador `;`, decimales con punto (D6).
- CA: usa los datos revisados si existen, si no el borrador.
- CA: celdas que empiecen por `=`, `+`, `-` o `@` se neutralizan (inyección en Excel).

**REQ-B5-11.** THE exportación SHALL registrar cuántos documentos y cuándo, y marcar cada documento como exportado; por defecto el CSV incluye solo los no exportados.

### No funcionales
**REQ-B5-12.** THE decisiones y exportaciones SHALL pasar por funciones de base con comprobación de rol, nunca por escrituras directas del cliente.
- CA: tests RLS de permitir y denegar por rol.

**REQ-B5-13.** THE páginas nuevas SHALL ser usables con teclado y en pantallas de 1280 px; el PDF se ve con el visor del navegador mediante el enlace firmado existente.

## Decisiones de Vidal
Aprobada la columna «Decisión» el 2026-11-09. Las alternativas quedan descartadas.

| # | Pregunta | Decisión | Alternativa descartada |
|---|---|---|---|
| D1 | ¿Quién revisa y quién exporta? | **Revisar:** propietario, editor y revisor. **Exportar:** propietario y editor | Solo el propietario: el rol revisor no tendría función |
| D2 | ¿Se puede aprobar con errores? | **Sí, confirmando cada error con un motivo** (p. ej. «El proveedor cambió de banco») | Nunca: un cambio de banco legítimo quedaría bloqueado |
| D3 | ¿Aprobación automática de lo «Listo para aprobar»? | **No en fase 1.** Se muestra el aviso y una persona aprueba | Aprobar sola: más rápido, pero la IA aún es simulada |
| D4 | ¿Qué se puede corregir? | **Campos de cabecera**: proveedor, CHE, número, fechas, moneda, importes, IVA, IBAN. Las líneas no | Editar también líneas: mucho más trabajo de interfaz |
| D5 | ¿Quién reintenta? | **Solo el propietario** | Propietario y editor |
| D6 | ¿Formato numérico del CSV? | **Punto decimal** (`1081.00`), legible por Excel suizo y por Abacus o bexio | Configurable por espacio ya |
| D7 | ¿Idioma de las pantallas nuevas? | **Español en B5**; DE/EN con next-intl en un bloque propio antes de la demo para Upwork | Montar next-intl ya en B5: duplica el trabajo de interfaz |

### Diferencias detectadas
| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Destino | Doc vivo y ADR-0004: paso `/steps/deliver` en el workflow A | B5: la exportación la pide una persona desde el panel, tras aprobar | D3 |
| Idioma | AGENTS (`ui`) y diseño: panel DE/EN/ES | Pantallas actuales solo en español | D7 |

## Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | Recargas continuas de `npm run dev` en el PC de Vidal dificultan probar interfaz | Pending | Diagnosticar antes de T8; mientras, modo producción |
| R2 | Visor de PDF incrustado bloqueado por cabeceras de Supabase Storage | Resuelto por diseño (ADR-0011 §9) | El visor usa una ruta propia; límite de 4,5 MB de Vercel pendiente antes de desplegar |

---
© 2026 VIDAL ECOSYSTEM.
