# Tareas · Spec 012

Estado: `[ ]` pendiente · `[~]` en curso · `[x]` hecho. Un agente por tarea; el revisor independiente nunca es quien implementó.

Bloqueadas: `spec.md`, `plan.md` y D1–D9 pendientes de aprobación de Vidal. **La fase 2 no empieza hasta que Vidal decida D1 con los resultados de la fase 1.** Nada se commitea ni se despliega sin orden de Vidal.

## Fase 1 · Estudio (sin código de producción)
- [ ] T1 `n8n` · Estudio de n8n 2.46.2 sobre la imagen fijada, en local: firma HMAC sin secreto en el JSON, `$env`/`$vars`, `crypto` en nodos de código, nodo IMAP (IDLE o sondeo, cuándo marca leído, si emite el cuerpo, solo cabeceras), ajustes de retención por workflow, modo de datos binarios, tope de bytes por ciclo, aviso por C desde un nodo con error deliberado (REQ-012-01, -06, -07, -14, -16, -17, -18, -19)
- [ ] T2 `devops` · Estudio de GreenMail 2.1.18: variables de usuarios y `0.0.0.0`, digest, licencia, RAM, alcance desde n8n por nombre de servicio (REQ-012-20)
- [ ] T3 `architect` · Informe de resultados (`docs/qa/`), ADR de D1 en borrador y propuesta final de D1 y D7 para Vidal

**Puerta:** Vidal decide D1 (y D7) con el informe de T3.

## Fase 2 · Implementación (TDD)
- [ ] T4 `qa` · Tests rojos primero: estructura de D y ajuste de `tests/unit/n8n-workflows.test.ts` sin debilitar A y C; módulo puro de filtrado y estado; bootstrap con variables opcionales y regresión (REQ-012-01 a 08, 10, 11, 16, 21, 22, 24)
- [ ] T5 `devops` · Servicio `mail-test` en `compose.dev.yml` con perfil, imagen fijada, y variante `--profile mail-test` en el job `compose` de CI (REQ-012-20)
- [ ] T6 `n8n` · Módulo puro de filtrado y estado, y `n8n/workflows/email-d.json`, hasta dejar en verde los tests de T4 (REQ-012-01 a 08, 10 a 14, 16 a 19, 24)
- [ ] T7 `n8n` · `n8n:bootstrap`: variables de email opcionales, credenciales de D, D importado inactivo (REQ-012-21)
- [ ] T8 `qa` · Script `npm run test:email-e2e` con GreenMail, n8n y el doble de la app; casos de REQ-012-23 y evidencias en `docs/qa/`
- [ ] T9 `security` · Modelo de amenazas en `docs/SECURITY.md`, búsqueda del secreto en las ejecuciones de n8n, repaso de nDSG (REQ-012-06, -13, -14, -15)
- [ ] T10 `architect` · ADR de D1 aprobado, runbook de alta de buzón y rotación, journal y `MEMORY.md`

## Detalle por tarea

| ID | Agente | Requisitos | Test que falla primero | Archivos | Criterio de hecho | Revisor independiente |
|---|---|---|---|---|---|---|
| T1 | `n8n` | 01, 06, 07, 14, 16, 17, 18, 19 | Guion de comprobaciones desechable que falla mientras no haya respuesta Verified a cada Unknown (sin código de producción) | Informe borrador en `docs/qa/`; scripts desechables fuera del repo o en el directorio temporal | Cada Unknown de la spec con respuesta Verified o con «no determinable» y motivo; ninguna clave ni dato real usados | `security` |
| T2 | `devops` (*) | 20 | Prueba de que GreenMail arranca con usuario de test y n8n lo alcanza por nombre; falla hasta que exista | Borrador de servicio y notas de T2 | Variables, digest, licencia y RAM Verified; sin tocar `compose.remote.yml` | `qa` |
| T3 | `architect` | todos | — (documento) | `docs/qa/2026-12-…-spec-012-estudio.md`, borrador de ADR (número libre: ADR-0016 está reservado al proveedor del servidor según `MEMORY.md`) | Informe con tabla Verified/Unknown y propuesta de D1 y D7; ninguna decisión tomada por el agente | `security` |
| T4 | `qa` | 01–08, 10, 11, 16, 21, 22, 24 | Todos los de esta tarea en rojo (D aún no existe) | `tests/unit/n8n-workflows.test.ts`, `tests/unit/email-filter.test.ts` (nombre a confirmar), tests de bootstrap | Tests en rojo por la razón correcta; A y C siguen en verde; regla de A y C no debilitada | `security` |
| T5 | `devops` (*) | 20 | Paso de CI nuevo en rojo mientras no exista el servicio | `docker/compose.dev.yml`, `.github/workflows/ci.yml` | `docker compose config` verde en CI con y sin el perfil, y el remoto sin `mail-test`; perfil apagado no cambia el arranque | `qa` |
| T6 | `n8n` | 01–08, 10–14, 16–19, 24 | Los tests de T4 | `n8n/workflows/email-d.json`, módulo puro bajo `n8n/` | Tests de T4 en verde; JSON sin secretos; `active: false`; los cuatro ajustes de retención presentes | `qa` |
| T7 | `n8n` (*) | 21 | Tests de bootstrap de T4 | `scripts/n8n-bootstrap.mts` | Sin variables de email el comportamiento actual es idéntico; con ellas D se importa inactivo; sin imprimir valores | `qa` |
| T8 | `qa` | 03, 05, 07, 08, 10, 11, 17, 18, 23, 24 | El script de e2e en rojo antes de que D funcione de punta a punta | `scripts/` y `tests/` del e2e, `docs/qa/` | Todos los casos de REQ-012-23 pasan o quedan documentados como Unknown con motivo; sin red externa | `security` |
| T9 | `security` | 06, 13, 14, 15 | Búsqueda del secreto en las ejecuciones de n8n tras un fallo provocado, en rojo si aparece | `docs/SECURITY.md`, `docs/qa/` | Amenazas ampliadas; secreto no hallado en ejecuciones; nDSG repasado; hallazgos con severidad | `qa` |
| T10 | `architect` | 09, 15 | — (documentos) | `docs/adr/`, `docs/runbooks/`, `docs/journal/AAAA-MM-DD.md`, `MEMORY.md` | ADR aprobado, runbook con lo que falta del buzón real (Pending) y entrada de journal | `qa` |

(*) **El ámbito requiere reparto.** `docker/` y `.github/` son de `devops`, que en `AGENTS.md` solo trabaja «cuando Vidal lo pida» para despliegue; el compose de desarrollo y el job de CI de esta spec exigen reparto explícito de Vidal. Igual con `scripts/n8n-bootstrap.mts` (T7): `scripts/` no figura en ningún ámbito de `AGENTS.md`, y `n8n` solo cubre `n8n/workflows/`. T6 también coloca código fuera de `n8n/workflows/` (módulo puro): pedir el mismo reparto.

## Notas
- Quien implementa una tarea no la revisa. T4 y T8 las escribe `qa` y las revisa `security`; T9 la escribe `security` y la revisa `qa`. En el informe final se distingue «revisión propia» de «revisión independiente».
- Los Unknown de T1 pueden cambiar REQ-012-07 y -17 (D7); si cambian, T3 lo anota y Vidal lo aprueba antes de la fase 2.
- Con D1 = (b), D6-b o un firmador (d) que no quepa en T5–T7, el plan se reabre (plan 012-bis); no se rebasa el límite de 10 tareas.

---
© 2026 VIDAL ECOSYSTEM.
