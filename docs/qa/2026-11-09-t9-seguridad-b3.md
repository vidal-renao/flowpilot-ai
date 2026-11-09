# QA · T9 · Revisión de datos enviados y logs (B3)

- **Resultado:** sin hallazgos bloqueantes.
- **Fecha:** 2026-11-09.
- **Revisor:** agente `security`, el mismo asistente que implementó B3. **No es una revisión independiente.**

| Comprobación | Resultado | Evidencia |
|---|---|---|
| El proveedor solo recibe el PDF y el idioma (REQ-B3-09) | OK | Test con el contexto exacto enviado |
| Sin consentimiento, nada sale hacia un proveedor externo (REQ-B3-08) | OK | Test; control: quitar la comprobación lo hace fallar |
| `ai_calls` sin texto del documento (REQ-B3-10) | OK | Test de columnas; fila real de T8 |
| Logs de extracción solo con ids, intento y código | OK | 4 `console.error` en `lib/server/extraction.ts` y la ruta; test con un error que contiene un nombre |
| SDKs de IA solo en `lib/ai/providers` (REQ-B3-01) | OK | Test de importaciones |
| `openai` y `anthropic` no se pueden activar por error | OK | La app no arranca con ellos (ADR-0009) |
| El borrador no es dato final (constitución §4.1) | OK | Todo termina en `revision`; nada sale a terceros |

## Pendiente
| # | Hallazgo | Propuesta |
|---|---|---|
| S5 | Con un proveedor real, el PDF completo sale de Suiza | Ya decidido en ADR-0009; DPA con el proveedor y aviso en la política de privacidad antes del primer cliente |
| S6 | `documents.extracted` guarda datos de la factura (IBAN, importes) | Retención de 90 días ya en ADR-0005; falta implementar la purga (pendiente de fase 1) |
| S4 | Revisión no independiente (también en B2) | Segunda revisión antes de producción |

---
© 2026 VIDAL ECOSYSTEM.
