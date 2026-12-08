# ADR-0011 · Revisión humana, reintentos y export CSV

- **Estado:** Aceptado
- **Fecha:** 2026-11-09
- **Decide:** Vidal Reñao Lopelo

## Contexto
B5 cierra el ciclo de la fase 1: revisar, corregir, aprobar o rechazar, reintentar ejecuciones fallidas y exportar lo aprobado. Detalle en `specs/005-revision-y-salida/`.

## Decisión
1. **Roles:** revisan propietario, editor y revisor; exportan propietario y editor; reintenta solo el propietario.
2. **Aprobar con errores** solo confirmando cada `fail` con un motivo. El servidor lo comprueba.
3. **Sin aprobación automática en fase 1.** «Listo para aprobar» es solo un aviso.
4. **Corrección de campos de cabecera**, guardada en `documents.reviewed`; el borrador de la IA no se toca. Las reglas de B4 se recalculan en el servidor.
5. **Rechazo con motivo de una lista fija.**
6. **CSV** según ADR-0004 con punto decimal; celdas que empiezan por `=`, `+`, `-` o `@` se neutralizan.
7. **Pantallas en español en B5.** Alemán e inglés con next-intl en un bloque propio antes de la demo para Upwork.
8. **Exportación manual desde el panel.** El paso `/steps/deliver` del workflow A queda para cuando haya aprobación automática.
9. **Visor de PDF incrustado servido desde la propia app** (misma URL de origen, `Content-Disposition: inline`), en lugar del enlace firmado de Storage. Así las cabeceras de marcos dependen de FlowPilot y no de Supabase (R2). El enlace firmado sigue para «Abrir en otra pestaña».

## Consecuencias
- (+) Nada llega a contabilidad sin una persona, como exige la constitución §4.
- (+) Cada error confirmado deja motivo y autor en `audit_log`.
- (−) Servir el PDF desde la app pasa por la función de Vercel, con límite de 4,5 MB por respuesta: mismo pendiente que la subida, a resolver antes del primer despliegue.
- (−) La demo para Upwork necesita el bloque de idiomas antes de grabarse.

## Enmienda (2026-12-08, decide Vidal)
El motivo de aprobar con errores es un **código de una lista fija** (cambio de cuenta confirmado, diferencia aceptada, no es duplicado, comprobado en el original, otro), no texto libre: `audit_log` no tiene plazo y no admite texto ni valores (ADR-0013). Hasta esta fecha el motivo se exigía pero no se guardaba.

---
© 2026 VIDAL ECOSYSTEM.
