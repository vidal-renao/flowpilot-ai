# ADR-0014 · Seguir en planes gratuitos (Vercel Hobby y Supabase Free)

- **Estado:** aceptado el 2026-11-12 por Vidal.
- **Contexto:** Vidal dispone solo de planes gratuitos de Vercel y Supabase y quiere seguir implementando así. Para la base de datos, FlowPilot usa un schema propio dentro de un proyecto Supabase ya existente.

## Decisión

1. **Base de datos:** schema `flowpilot` en el proyecto de Zúrich (`upuhppsbolpdpaighzfq`), que ya lo contiene. No se crea otro proyecto. Se mantienen las reglas de ADR-0001 y de la constitución: no tocar `public` ni otros schemas, nada de triggers en `auth.users`, cambios solo por migraciones.
2. **Despliegue:** Vercel Hobby (ADR-0012 decisión 3). Nada se contrata.
3. **Alcance mientras dure esto: desarrollo, pruebas y demo, solo con documentos de prueba o anonimizados.** No se suben facturas reales de clientes.

## Riesgos que se aceptan por esta decisión (y solo mientras no haya datos reales)

| Riesgo | Por qué se acepta | Qué lo cambia |
|---|---|---|
| RR-15 · sin copias ni restauración | Los datos son de prueba; el esquema se reconstruye desde `supabase/migrations/` | Primer cliente real: Supabase Pro o volcado propio (`docs/runbooks/restaurar.md`) |
| RR-18 · Hobby es solo uso no comercial | Demo y portfolio no son uso comercial de pago | Primer cliente de pago: Vercel Pro |
| Cuotas gratuitas (almacenamiento, ancho de banda, filas) compartidas con las demás apps del proyecto | Volumen de prueba muy bajo | Alerta de uso (RR-13) |
| Los proyectos gratuitos de Supabase se pausan tras unos días sin actividad (a mi entender; comprobar en el Dashboard) | La pausa afecta a todas las apps del proyecto compartido | Si molesta, un job de actividad o Pro |

## Qué no cambia
RLS forzada, validación determinista, aprobación humana, minimización de datos y consentimiento nDSG siguen igual: no dependen del plan.

## Consecuencias
- El bloqueo «primer cliente real» de SECURITY §7 sigue en pie, pero ya no frena el MVP.
- MFA (A-3) sigue siendo un ajuste gratuito en Supabase Auth: se recomienda activarlo igualmente.
- Para B12 (k3s en VPS) haría falta un VPS de pago: sigue fuera.

---
© 2026 VIDAL ECOSYSTEM.
