# ADR-0009 · Extracción con IA: proveedor simulado y datos mínimos

- **Estado:** Aceptado
- **Fecha:** 2026-11-06
- **Decide:** Vidal Reñao Lopelo

## Contexto
B3 añade la extracción de facturas. Vidal está en formación y no quiere pagar uso de API por ahora. Además hay que fijar qué datos saldrán de Suiza cuando se use un proveedor real. Detalle en `specs/003-extraccion-ia/`.

## Decisión
1. **Solo proveedor `simulated` en B3.** Determinista, sin red y sin coste. OpenAI y Claude se implementan en una tarea aparte cuando Vidal dé el OK al gasto.
2. **Al proveedor real se enviará el PDF completo de ese documento** y el idioma del espacio. Nada más.
3. **Sin consentimiento nDSG**, no se envía nada: el documento va a revisión sin datos y la llamada queda como `blocked_no_consent`.
4. **Umbral de confianza 0,8** (`AI_MIN_CONFIDENCE`): por debajo, el campo es dudoso; se guarda igualmente.
5. **Solo facturas en B3.** Presupuestos y pedidos quedan `desconocido`.
6. **Proveedor global por variable** (`AI_PROVIDER`) en fase 1. La columna por espacio de ADR-0003 se aplaza.

## Consecuencias
- (+) B3 se construye y prueba entero sin gasto.
- (+) El mismo contrato de tests servirá para los proveedores reales.
- (−) La demo de Upwork no prueba la calidad de extracción hasta tener un proveedor real.
- (−) Con el PDF completo, cada llamada real cuesta más que enviando solo texto.

## Relación con ADR-0003
ADR-0003 sigue vigente para producción: OpenAI por defecto y Claude como segundo proveedor. Esta decisión solo aplaza su implementación y la elección por espacio.

---
© 2026 VIDAL ECOSYSTEM.
