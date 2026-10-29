# Spec 001 · Fase 1 · Núcleo

- **Estado:** Borrador
- **Puerta de salida:** demo de extremo a extremo + vídeo para Upwork.

## Objetivo
Un PDF de factura entra por webhook o subida, la IA extrae los campos, las reglas suizas lo validan, lo dudoso pasa por la bandeja de revisión y lo aprobado sale en CSV. Todo visible en el panel de ejecuciones.

## Historias
1. Como propietario, creo un espacio de trabajo e invito a un revisor.
2. Como propietario, acepto expresamente el uso de proveedores de IA fuera de Suiza antes de activar la extracción.
3. Como sistema externo, envío un PDF firmado con HMAC al webhook del espacio y recibo `202` con un id de ejecución.
4. Como usuario, subo un PDF a mano.
5. Como revisor, veo el PDF junto a los campos extraídos, corrijo, apruebo o rechazo; cada decisión queda en `audit_log`.
6. Como propietario, veo cada ejecución con sus pasos, duración, errores y un botón «Reintentar».
7. Como propietario, descargo un CSV con los documentos aprobados.

## Alcance
| Entra | No entra (fase 2+) |
|---|---|
| Auth Supabase, espacios, roles, RLS | Leads (workflow B) |
| Webhook HMAC + subida manual | Email entrante, HubSpot |
| Workflows A y C en n8n local | Auditor de workflows n8n |
| Adaptador IA (OpenAI por defecto) | VPS, Docker en producción |
| Validación: IVA 8,1/2,6/3,8 %, IBAN, duplicados, cambio de IBAN | Stripe, Entra ID |
| Bandeja de revisión, panel de ejecuciones, export CSV | |

## Criterios de aceptación
- [ ] Un usuario de un espacio no puede leer ni escribir nada de otro (test de RLS).
- [ ] Webhook con firma inválida, timestamp fuera de ventana o archivo > límite → rechazado sin guardar.
- [ ] n8n caído → la ejecución queda en cola y se procesa al volver.
- [ ] Respuesta de IA que no cumple el esquema Zod → nunca se guarda como dato final.
- [ ] IVA o IBAN inválido → bandeja de revisión, nunca CSV directo.
- [ ] Ningún log ni `ai_calls` contiene texto del documento.
- [ ] Tres fallos seguidos → estado `fallido`, aviso y botón «Reintentar».

## Abierto
- n8n en desarrollo: `npx` o `docker compose`.
- Base interna de n8n en fase 1: SQLite local o schema `n8n`.

Siguiente artefacto: `plan.md` y `tasks.md` (agente `architect`).

---
© 2026 VIDAL ECOSYSTEM.
