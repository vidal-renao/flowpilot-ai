# Tareas · Spec 012

Estado: `[ ]` pendiente · `[~]` en curso · `[x]` hecho. Un agente por tarea; el revisor independiente nunca es quien implementó.

Bloqueadas: `spec.md`, `plan.md` y D1–D10 pendientes de aprobación de Vidal (borrador revisado, 3.ª pasada). **La fase 2 no empieza hasta que Vidal decida D1 y D7 con el informe de T3.** Este plan vale solo para D1 = (a); (d) o (b) lo reabren como 012-bis. Nada se commitea ni se despliega sin orden de Vidal. Máximo 10 tareas por fase: fase 1 = 3, fase 2 = 7.

## Fase 1 · Estudio (sin código de producción)
- [ ] T1 `devops` · Buzón de test: GreenMail 2.1.18 desechable, con variables de usuarios y `0.0.0.0`, digest, licencia, RAM, alcance desde n8n por nombre de servicio y un correo de prueba con PDF (REQ-012-20). **Va primero: T2 lo necesita**
- [ ] T2 `n8n` · Estudio de n8n 2.46.2 sobre la imagen fijada y contra el buzón de T1: firma HMAC sin secreto en JSON ni `$env` global, nodo IMAP (IDLE o sondeo, re-emisión de pendientes, lectura solo de estructura, cuándo marca leído, cuerpo en memoria), concurrencia, cerrojo con latido y persistencia a mitad de ejecución (y en ejecuciones con error), retención por workflow, binarios, tope de bytes por pasada, aviso por C con error deliberado, edición del estado para rescatar (REQ-012-01, -06, -07, -14 a -19, -25, -26)
- [ ] T3 `architect` · Informe de resultados (`docs/qa/`), borrador del ADR de D1 y propuesta final de D1 y D7 para Vidal

**Puerta:** Vidal decide D1 y D7 con el informe de T3.

## Fase 2 · Implementación (TDD)
- [ ] T4 `qa` · Tests rojos primero: estructura de D (REQ-012-06, -12, -13, -14, -19, -22, con la clasificación fija A/C frente a D), módulo puro (identidad en tres niveles, clave con tamaño, fallos transitorios/401/429, plazo con pausas, cerrojo con latido, cuarentena, rescate), sincronía módulo–JSON, bootstrap con variables opcionales y regresión
- [ ] T5 `devops` · Servicio `mail-test` en `compose.dev.yml` con perfil, imagen fijada, variables de entorno de `compose` que necesite D, y variante `--profile mail-test` en el job `compose` de CI (REQ-012-20)
- [ ] T6 `n8n` · Módulo puro y `n8n/workflows/email-d.json` hasta dejar en verde los tests de T4 (REQ-012-01 a 08, 10 a 14, 16 a 19, 22, 24 a 26)
- [ ] T7 `n8n` · `n8n:bootstrap`: variables de email opcionales, lista base y opcional de workflows, D importado inactivo; documentar las variables nuevas en `docker/.env.example`, `docker/README.md` y README (REQ-012-21)
- [ ] T8 `qa` · Script `npm run test:email-e2e` con GreenMail, n8n y el doble de la app; casos de REQ-012-23 y evidencias en `docs/qa/`
- [ ] T9 `security` · Modelo de amenazas en `docs/SECURITY.md`; ejecuta y revisa la búsqueda del secreto y del canario de datos personales en ejecuciones, logs y estado (REQ-012-06, -13, -14, -15)
- [ ] T10 `architect` · ADR de D1 aprobado, con plazo del estado y justificación frente a ADR-0008; runbook de alta de buzón, rotación, rescate de cuarentena y reanudación de pausa (pausar D antes de editar el estado); journal y `MEMORY.md`

## Detalle por tarea

| ID | Agente | Depende de | Requisitos | Test que falla primero | Archivos | Criterio de hecho | Revisor independiente |
|---|---|---|---|---|---|---|---|
| T1 | `devops` (*) | — | 20 | Guion que arranca GreenMail, entrega un correo con PDF y lo lee por IMAP; falla hasta que exista | Servicio desechable; notas en `docs/qa/` (*) | Variables, digest, licencia y RAM Verified; sin tocar `compose.remote.yml` | `qa` |
| T2 | `n8n` (*) | T1 | 01, 06, 07, 14–19, 25, 26 | Guion desechable que falla mientras un Unknown carezca de respuesta (sin código de producción) | Informe borrador en `docs/qa/` (*); scripts desechables fuera del repo | Cada Unknown con respuesta Verified o «no determinable» y motivo; ninguna clave ni dato real | `security` |
| T3 | `architect` | T1, T2 | todos | — (documento) | `docs/qa/…-spec-012-estudio.md` (*), borrador de ADR (número libre: ADR-0016 está reservado al proveedor del servidor según `MEMORY.md`) | Tabla Verified/Unknown; propuesta de D1 y D7; ninguna decisión tomada por el agente | `security` |
| T4 | `qa` | puerta de Vidal | 01–08, 10–14, 16–19, 21, 22, 24–26 | Todos en rojo (D aún no existe) | `tests/unit/n8n-workflows.test.ts`, `tests/unit/email-filter.test.ts` (nombre a confirmar), tests de sincronía y de bootstrap | Rojos por la razón correcta; A y C en verde; reglas de A y C no debilitadas | `security` |
| T5 | `devops` (*) | puerta de Vidal | 20 | Paso de CI nuevo en rojo mientras no exista el servicio | `docker/compose.dev.yml`, `.github/workflows/ci.yml` | `docker compose config` verde con y sin el perfil; remoto sin `mail-test`; perfil apagado no cambia el arranque | `qa` |
| T6 | `n8n` (*) | T4 | 01–08, 10–14, 16–19, 22, 24–26 | Los tests de T4 | `n8n/workflows/email-d.json`, módulo puro bajo `n8n/` | T4 en verde; JSON sin secretos; `active: false`; retención y `errorWorkflow` presentes | `qa` |
| T7 | `n8n` (*) | T4 | 21 | Tests de bootstrap de T4 | `scripts/n8n-bootstrap.mts`, `docker/.env.example`, `docker/README.md`, README | Sin variables de email el comportamiento actual es idéntico; con ellas D se importa inactivo; variables documentadas; sin imprimir valores | `qa` |
| T8 | `qa` (*) | T5, T6, T7 | 02–05, 07, 08, 10, 11, 13, 14, 16–18, 23–26 | El script en rojo antes de que D funcione de punta a punta | Script en `scripts/` (*) y entrada en `package.json` (*), `docs/qa/` | Todos los casos de REQ-012-23 pasan o quedan como Unknown con motivo; sin red externa | `security` |
| T9 | `security` | T8 | 06, 13, 14, 15 | Búsqueda del secreto y del canario en ejecuciones, logs y estado, en rojo si aparecen | `docs/SECURITY.md`, `docs/qa/` | Amenazas ampliadas; secreto y canario no hallados fuera del estado permitido; nDSG repasado; hallazgos con severidad | `qa` |
| T10 | `architect` | T9 | 09, 15, 26 | — (documentos) | `docs/adr/`, `docs/runbooks/`, `docs/journal/AAAA-MM-DD.md`, `MEMORY.md` | ADR aprobado; runbook con lo pendiente del buzón real (Pending); entrada de journal | `qa` |

(*) **El ámbito requiere reparto.** `docker/` y `.github/` son de `devops`, que en `AGENTS.md` solo trabaja «cuando Vidal lo pida» para despliegue (T1, T5). `scripts/` y `package.json` no figuran en ningún ámbito: T7 (`n8n-bootstrap.mts`) y T8 (script de e2e; `qa` solo tiene `tests/**`). `docs/qa/` tampoco está asignado de forma expresa: T1, T2 y T3 escriben ahí. T6 coloca además código fuera de `n8n/workflows/` (módulo puro en `n8n/lib/`; el ámbito de `n8n` es solo `n8n/workflows/`). T7 toca README y `docker/README.md`, fuera del ámbito de `n8n`.

## Cobertura de requisitos
Ningún requisito queda sin tarea que lo pruebe: REQ-012-12, -13 y -19 en T4 (estructura) y T8 (byte a byte para -13); -06 y -14 en T4 (estructura), T8 y T9 (búsqueda y canario); -17, -18, -25 y -26 en T4 (módulo) y T8 (e2e); -09 y -15 son documentales (T10).

## Notas
- Quien implementa una tarea no la revisa. T4 y T8 las escribe `qa` y las revisa `security`; T9 la escribe `security` y la revisa `qa`. El informe final distingue «revisión propia» de «revisión independiente».
- Los Unknown de T2 pueden cambiar REQ-012-07, -17 y -25 (D7); si cambian, T3 lo anota y Vidal lo aprueba antes de la fase 2.
- Con D1 = (d) o (b), o con D6-b, el plan se reabre como 012-bis; no se rebasa el límite de 10 tareas por fase.

---
© 2026 VIDAL ECOSYSTEM.
