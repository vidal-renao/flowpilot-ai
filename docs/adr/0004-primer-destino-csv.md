# ADR-0004 · Primer destino: export CSV; HubSpot en fase 2

- **Estado:** Aceptado
- **Fecha:** 2026-10-29
- **Decide:** Vidal Reñao Lopelo

## Contexto
El módulo Conexiones está planificado en fase 2. La fase 1 debe cerrar el ciclo documento → validación → revisión → destino para la demo.

## Decisión
- `POST /steps/deliver` en fase 1 genera un **export CSV** por espacio (UTF-8 con BOM, separador `;`, formato numérico suizo configurable) descargable desde el panel.
- Solo se exportan documentos en estado `aprobado` (reglas pasadas o revisión humana).
- La interfaz `Destination` se define ya, para añadir HubSpot (fase 2), pain.001 y Pipedrive (fase 3) sin tocar el workflow.

## Consecuencias
- (+) Sin OAuth, sin claves de terceros, sin envíos externos: cumple «nada se envía a terceros sin aprobación».
- (+) Útil de verdad para fiduciarias y contabilidad.
- (−) La demo no muestra integración con CRM hasta fase 2.

---
© 2026 VIDAL ECOSYSTEM.
