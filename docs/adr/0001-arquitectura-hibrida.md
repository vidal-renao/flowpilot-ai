# ADR-0001 · Arquitectura híbrida: la app guarda y valida, n8n orquesta

- **Estado:** Aceptado
- **Fecha:** 2026-10-29
- **Decide:** Vidal Reñao Lopelo

## Contexto
n8n es un proceso Node siempre encendido; Vercel solo ejecuta funciones cortas y Supabase no aloja procesos. Además, el producto necesita multi-cliente, revisión humana, validación y auditoría, que n8n no trae de serie.

## Decisión
- **Vercel (Next.js)** recibe webhooks/subidas, firma HMAC por espacio, valida con Zod, guarda en Supabase, encola y responde `202`.
- **n8n** solo encadena pasos llamando a la API (`/steps/extract`, `/steps/validate`, `/steps/deliver`, `/steps/qualify`, `/executions/{id}/failed`). Arranca con el id de ejecución, nunca con el documento.
- **La API es la única** que habla con la IA y con los destinos. n8n usa un token de servicio propio y nunca recibe claves.
- **Cola en Supabase** (`flowpilot.jobs`) con reintentos (1, 5, 30 min). Si n8n cae, nada se pierde.
- n8n: local en fase 1 (+ túnel gratuito), VPS en fase 2 (requiere OK de Vidal).
- Workflows versionados como JSON en `n8n/workflows/`.

## Consecuencias
- (+) La app funciona y guarda aunque n8n esté caído.
- (+) Claves y lógica de negocio fuera de n8n: auditable y testeable.
- (+) El cliente sigue viendo y ajustando workflows en n8n.
- (−) Más endpoints que mantener; latencia extra por las llamadas HTTP.
- (−) En fase 1 la demo depende del PC encendido y del túnel.

## Alternativas descartadas
- **Todo en n8n** (IA y CRM desde nodos): claves en n8n, sin multi-cliente ni RLS.
- **Sin n8n** (todo en la app): pierde el valor de cara a la oferta de Upwork y la visibilidad de workflows para el cliente.

---
© 2026 VIDAL ECOSYSTEM.
