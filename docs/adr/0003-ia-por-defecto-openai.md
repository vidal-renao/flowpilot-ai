# ADR-0003 · IA por defecto: OpenAI, con Claude como segundo proveedor

- **Estado:** Aceptado
- **Fecha:** 2026-10-29
- **Decide:** Vidal Reñao Lopelo

## Contexto
El cliente de Upwork trabaja con OpenAI. Ya existe código reutilizable con Claude (`invoice-auto`) y un adaptador multi-proveedor (`jobpilot-ai`, `lib/ai/providers/*`).

## Decisión
- Interfaz única `AiProvider` en `lib/ai/` con dos implementaciones: `openai` (por defecto) y `anthropic`.
- Proveedor configurable por espacio de trabajo (`workspaces.ai_provider`), por defecto `openai`.
- Salidas siempre validadas con un esquema Zod común (campos + confianza por campo). Una respuesta que no pasa el esquema es error técnico → reintento o revisión.
- Cada llamada se registra en `flowpilot.ai_calls` (proveedor, modelo, tokens, coste, duración), sin el texto del documento.
- Claves solo en variables de entorno del servidor.
- Modelos concretos y precios se fijan en la spec de extracción, verificados en la documentación del proveedor en ese momento.

## Consecuencias
- (+) Alineado con el cliente de Upwork; la demo puede cambiar de proveedor en vivo.
- (+) Tests de contrato iguales para ambos proveedores (`tests/contract/`).
- (−) Dos SDKs que mantener.
- (−) Uso de pago por llamada en ambas APIs: **cargar crédito requiere OK de Vidal**.
- (−) Ambos procesan fuera de Suiza → consentimiento por espacio obligatorio (constitución §5.2).

## Nota (2026-11-06)
ADR-0009 aplaza los proveedores reales y la columna `workspaces.ai_provider`. Esta decisión sigue vigente para producción.

---
© 2026 VIDAL ECOSYSTEM.
