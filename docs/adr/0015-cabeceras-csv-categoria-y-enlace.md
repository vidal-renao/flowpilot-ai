# ADR-0015 · Cabeceras del CSV, catálogo de categorías y enlace desde revisión

- **Estado:** Aceptado
- **Fecha:** 2026-11-20
- **Decide:** Claude, por delegación explícita de Vidal («quiero seguir con el siguiente paso... hazlo»)

## Contexto
Tres preguntas de producto quedaron abiertas desde B11/B7 (`MEMORY.md` «Siguiente paso» punto 6, journal `docs/journal/2026-11-12.md`):
1. ¿Las cabeceras del CSV deben ir en español, o traducirse según el idioma del espacio?
2. ¿La categoría contable debe seguir siendo texto libre, o pasar a un catálogo cerrado por espacio?
3. ¿Hace falta un enlace de descarga del CSV desde la bandeja de revisión (`/revision`), y no solo desde la página del espacio?

## Decisión

**1. Cabeceras del CSV: se quedan fijas, en español (`documento_id`, `archivo`, `proveedor`, `che`…), sin traducir por idioma de espacio.**
Razón: son un contrato técnico con software de contabilidad (Abacus, bexio, Excel), que en Suiza se importa mapeando columnas una vez en un asistente, no por nombre de cabecera. Mantenerlas fijas evita que un espacio alemán o inglés rompa un mapeo ya configurado el día que alguien cambie el idioma de la interfaz. `CSV_COLUMNS` (`lib/export/csv.ts`) sigue siendo la fuente de verdad; no se traduce.
No requiere cambio de código: ya era así (ADR-0004, ADR-0011 §6-7).

**2. Categoría contable: se queda como texto libre con sugerencias por similitud (B11, ADR-0012 decisión 4). No se construye un catálogo cerrado por espacio.**
Razón: un catálogo por espacio exige tabla nueva, migración, RLS y una pantalla de gestión (CRUD) solo para que cada PYME mantenga su propia lista — sobreingeniería para el MVP, en contra de la constitución §(simplicidad). El mecanismo ya implementado (embeddings sobre facturas aprobadas, sugerencia por proveedor o por similitud, `lib/server/embeddings.ts`) ya empuja hacia categorías consistentes sin imponer una lista cerrada, y la persona siempre decide el texto final (constitución §4.1). Si en producción con clientes reales se ve que el texto libre deriva en categorías inconsistentes, se revisa esta decisión con datos reales, no antes.
No requiere cambio de código: ya era así.

**3. Enlace de descarga del CSV añadido a la bandeja de revisión (`/revision`).**
Razón: quien revisa y aprueba documentos es quien más necesita exportar justo después, sin volver a la página del espacio. Mismo control de rol que en el espacio (propietario o editor, vía RPC `has_role`), mismo endpoint `/api/exports/[id]/csv`.
Implementado: `app/(app)/panel/[id]/revision/page.tsx` (enlace junto al contador de pendientes) + clave `revision.csv` en los tres catálogos (`messages/*.json`).

## Consecuencias
- (+) Sin trabajo nuevo en los puntos 1 y 2: eran ya la decisión correcta, solo quedaban sin documentar.
- (+) El enlace del punto 3 reutiliza el mismo endpoint y control de permisos ya probado; sin lógica nueva en el servidor.
- (−) Si en el futuro un cliente real necesita cabeceras de CSV en su propio idioma (p. ej. para un ERP alemán que sí matchea por nombre de columna), esto exige revisar el punto 1; de momento es hipotético.

---
© 2026 VIDAL ECOSYSTEM.
