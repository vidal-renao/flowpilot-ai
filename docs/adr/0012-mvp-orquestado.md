# ADR-0012 · MVP orquestado por agentes

- **Estado:** aceptado el 2026-11-12 por Vidal.
- **Contexto:** Vidal pide que Claude orqueste el proyecto con subagentes, trabaje sin supervisión continua y entregue un MVP óptimo. Las cuatro decisiones abiertas del `docs/plans/001-mvp-orquestado.md` quedan resueltas aquí.

## Decisiones

1. **Extracción sin API de pago.** El proveedor `simulated` de ADR-0009 se mantiene para tests, pero deja de ser el que corre en desarrollo. Se añade un proveedor `local` que lee el texto del PDF y extrae los campos con reglas deterministas (CHE, IBAN, importes, fechas, tipo de IVA). No llama a ningún servicio externo, no tiene coste y no envía datos fuera: eso lo deja **fuera del consentimiento nDSG**, porque nada sale de Suiza.
   - Sustituye a ADR-0003 solo en cuanto al proveedor por defecto en desarrollo. OpenAI sigue siendo el proveedor previsto cuando Vidal decida pagar: basta cambiar `AI_PROVIDER`.
   - Lo que el proveedor local no sepa leer se marca con confianza baja y va a la bandeja de revisión, igual que antes.
2. **Migraciones aditivas sin preguntar.** Claude aplica en Zúrich las migraciones que solo añaden objetos, con sus tests RLS en verde, y lo informa después. Borrar o modificar de forma destructiva sigue exigiendo OK expreso (constitución §3.5).
3. **Despliegue en Vercel Hobby.** El MVP se despliega para tener una URL demostrable. Hobby no admite uso comercial: el primer cliente de pago exigirá Pro. No se contrata nada ahora.
4. **Embeddings dentro del MVP, con Supabase.** Se usa `pgvector` en el schema `flowpilot` y el modelo `gte-small` ejecutado por Supabase en una Edge Function propia (`flowpilot-embed`). No hay llamadas a proveedores de pago ni salida de datos. Primer uso: sugerir la cuenta contable a partir de las facturas ya aprobadas del mismo espacio.
   - La sugerencia **nunca escribe el dato final**: entra en la bandeja de revisión como propuesta, según la constitución §4.1.
   - Los vectores son dato personal derivado: heredan la retención de 90 días de ADR-0005 y se borran con su documento.

## Consecuencias

- El MVP deja de depender de datos inventados: lo que se ve en pantalla sale del PDF.
- La Edge Function es el primer objeto que FlowPilot despliega fuera del schema `flowpilot` en el proyecto compartido. Se nombra con prefijo propio para no chocar con otras apps.
- Queda pendiente, cuando haya presupuesto, comparar el acierto del proveedor local con el de OpenAI sobre el mismo juego de PDFs.

---
© 2026 VIDAL ECOSYSTEM.
