# Spec 002 · B2 · Orquestación n8n

- **Estado:** Aprobada por Vidal el 2026-11-06, con las recomendaciones D1–D6. Sin implementar.
- **Agente:** `architect`. **Fecha:** 2026-11-06.
- **Viene de:** Spec 001, bloque B2. ADR-0001, ADR-0006, constitución §2.3, §4.4 y §5.4.
- **Puerta de entrada:** T11 de la spec 001 en verde (2026-11-06). Decisiones en ADR-0008.

## Objetivo
Un documento en cola llega solo a n8n, recorre el workflow A y termina en `revision` o, tras agotar reintentos, en `fallido`. Todo queda trazado en `executions` y `execution_steps`. Si n8n está caído, nada se pierde ni se consume un intento.

## Alcance
| Entra | No entra |
|---|---|
| Worker de la cola en un contenedor | Extracción real con IA (B3) |
| Migración 0007: reclamar, liberar, registrar pasos y fallos | Reglas suizas reales (B4) |
| API para el worker y para n8n, con tokens de servicio | `/steps/deliver`, bandeja, panel de ejecuciones, «Reintentar» y CSV (B5) |
| `/steps/extract` y `/steps/validate` como esqueleto (D5) | Workflow B de leads (fase 2) |
| Workflows A y C en JSON, importables en n8n | Vercel, k3s, Helm, VPS y túnel |

## Máquina de estados
| Evento | Job | Ejecución | Documento |
|---|---|---|---|
| Ingesta (ya existe) | `pending` | `en_cola` | `recibido` |
| Worker reclama | `running`, intento +1 | `en_curso` | `extrayendo` |
| n8n no responde | `pending`, intento −1, espera 60 s | `en_cola` | `recibido` |
| `validate` termina | `done` | `completado` (D4) | `revision` (D4) |
| Fallo con intentos libres | `pending`, espera según D2 | `en_cola` | `recibido` |
| Fallo sin intentos libres | `failed` | `fallido` | `fallido` |
| Bloqueo caducado | Igual que un fallo con código `lock_timeout` | | |

## Requisitos

### Cola y worker
**REQ-B2-01.** WHEN el worker pide trabajo, THE API SHALL reclamar como máximo el lote pedido de jobs `pending` con `run_after` vencido, sin que dos workers obtengan el mismo.
- CA: dos reclamaciones simultáneas sobre un job devuelven ese job a una sola.
- Límite: sin jobs, respuesta vacía y código 200.

**REQ-B2-02.** WHEN el worker recibe un job, THE worker SHALL llamar al webhook del workflow A enviando solo `executionId` y `attempt`.
- CA: el cuerpo enviado a n8n no contiene documento, nombre de archivo ni datos del espacio.

**REQ-B2-03.** IF n8n no responde o devuelve 5xx, THEN THE worker SHALL liberar el job sin consumir el intento.
- CA: con n8n parado, un documento sigue en cola tras más de cuatro ciclos, con su contador de intentos en 0, y se procesa al arrancar n8n.
- Es el criterio «n8n caído» de la spec 001.

**REQ-B2-04.** WHILE un job esté `running`, IF su bloqueo supera `JOB_LOCK_TIMEOUT_S` (900 s), THEN THE siguiente reclamación SHALL tratarlo como fallo con código `lock_timeout`.
- CA: un job con bloqueo caducado vuelve a la cola o pasa a `failed` según sus intentos.
- El plazo supera la suma de los pasos, cada uno limitado a 300 s.

**REQ-B2-05.** IF la API no responde, THEN THE worker SHALL seguir en marcha y reintentar con espera creciente hasta 60 s. WHEN reciba SIGTERM, THE worker SHALL terminar el lote en curso y salir.
- CA: caída y vuelta de la API sin reiniciar el contenedor; salida limpia con `docker compose stop`.

### API de pasos
**REQ-B2-06.** THE endpoints de esta spec SHALL exigir `Authorization: Bearer <token>`, comparado en tiempo constante, y responder 401 genérico en cualquier otro caso.
- CA: sin token, con token incorrecto o con un token de otro consumidor, 401 y sin cambios en la base.
- CA: n8n no puede reclamar jobs y el worker no puede registrar pasos (D1).

**REQ-B2-07.** THE endpoints SHALL validar cuerpo y parámetros con Zod y rechazar con 400 sin tocar la base.
- CA: id que no es uuid, intento negativo, campos extra y código de error desconocido dan 400.

**REQ-B2-08.** WHEN llega `POST /api/steps/extract` con ejecución e intento vigentes, THE API SHALL registrar el paso y responder sin escribir `extracted` ni `confidence`.
- CA: tras el paso, `documents.extracted` sigue en null.
- B3 sustituye este esqueleto.

**REQ-B2-09.** WHEN llega `POST /api/steps/validate` tras un `extract` correcto del mismo intento, THE API SHALL responder `{ "next": "review" }` y dejar los estados de la fila «`validate` termina».
- CA: sin `extract` previo, 409 sin cambios.
- La constitución §4.2 se cumple por defecto: sin extracción ni reglas, todo va a revisión.

**REQ-B2-10.** IF una petición trae un intento distinto del vigente, THEN THE API SHALL responder 409 sin cambios. WHEN se repite un paso correcto, THE API SHALL devolver el mismo resultado sin duplicar la fila.
- CA: un reintento de red no crea dos pasos; un n8n retrasado no pisa el intento nuevo.

**REQ-B2-11.** WHEN llega `POST /api/executions/{id}/failed`, THE API SHALL aplicar la política de reintentos de D2 y guardar solo el código de error.
- CA: cada espera coincide con D2 con margen de ±5 s; agotados los intentos, estados `failed` y `fallido`.
- CA: dos avisos del mismo intento cuentan como uno.
- CA: `last_error` sale de una lista fija, nunca de texto enviado por n8n.

### Workflows
**REQ-B2-12.** THE workflow A SHALL ejecutar webhook → `extract` → `validate` → switch por `next`, sin reintentos propios en los nodos HTTP.
- CA: un documento de prueba llega a `revision` con dos pasos `ok` en `execution_steps`.

**REQ-B2-13.** WHEN falla un nodo HTTP del workflow A, THE salida de error del nodo SHALL avisar a `/api/executions/{id}/failed` con el código de ese paso. WHEN falla el motor, THE workflow C SHALL enviar a `POST /api/engine-errors` solo el id de ejecución de n8n, el id del workflow y el nombre del nodo.
- CA: con la API devolviendo 500 en `extract`, la ejecución se reintenta según D2.
- CA: `/api/engine-errors` rechaza cualquier campo extra, deja log y aviso según D6, y no cambia ninguna ejecución.
- Si n8n muere o falla el aviso, actúa REQ-B2-04.

**REQ-B2-14.** THE workflows SHALL guardarse como JSON en `n8n/workflows/` sin tokens, y un script SHALL importarlos, crear la credencial y publicarlos.
- CA: un test falla si un JSON contiene un valor con forma de token o una credencial en claro.
- CA: desde un volumen limpio, el script deja A y C publicados sin pasos manuales en el editor.

### Avisos y entorno
**REQ-B2-15.** WHEN una ejecución pasa a `fallido`, THE API SHALL enviar un aviso con solo ids y código, según D6. IF el aviso falla, THEN THE API SHALL conservar el estado `fallido`.
- CA: con el servicio de avisos caído, la transición se completa y queda un log con ids.

**REQ-B2-16.** THE `docker compose` de desarrollo SHALL levantar worker, n8n y Postgres, y el worker SHALL correr sin root.
- CA: `docker compose config` pasa en CI y el proceso del contenedor no tiene uid 0.
- CA: el worker no recibe `SUPABASE_SERVICE_ROLE_KEY` ni claves de IA.

**REQ-B2-17.** THE tokens SHALL admitir rotación sin parada: durante la rotación vale el actual y el anterior.
- CA: test con ambos válidos y con el anterior retirado.

### No funcionales
**REQ-B2-18.** THE logs y `execution_steps` SHALL contener solo ids, códigos, duraciones e intentos.
- CA: un test comprueba las claves registradas por API y worker.

**REQ-B2-19.** THE migración 0007 SHALL crear sus funciones solo para `service_role`, tocar solo `flowpilot` y mantener la RLS forzada.
- CA: tests RLS de denegación para `anon`, `authenticated` y otro espacio; repaso de Advisors tras aplicarla.

## Decisiones de Vidal
Aprobada la columna «Decisión» el 2026-11-06. Las alternativas quedan descartadas.

| # | Pregunta | Decisión | Alternativa descartada |
|---|---|---|---|
| D1 | ¿Cómo llega el worker a la cola y con qué tokens? | Por la API, sin credenciales de base. Tres tokens: `FLOWPILOT_SERVICE_TOKEN` (n8n → API), `FLOWPILOT_WORKER_TOKEN` (worker → API) y `N8N_TRIGGER_TOKEN` (worker → n8n) | Postgres directo con rol propio: menos llamadas a Vercel, pero un rol nuevo en el proyecto compartido |
| D2 | ¿Cuántos intentos? | **4 intentos:** el inicial y 3 reintentos a 1, 5 y 30 min | **3 intentos:** esperas de 1 y 5 min; los 30 min nunca se usarían |
| D3 | ¿Quién reintenta y qué se guarda del error? | La cola de la API; n8n solo avisa. Se guardan nodo y código de una lista fija | El diseño envía también «mensaje»; ese texto puede llevar datos personales |
| D4 | ¿Cómo queda la ejecución al llegar a revisión? | Ejecución `completado`, documento `revision`: lo automático ha terminado | Añadir un estado `en_revision` al enum; más preciso, más migración |
| D5 | ¿Qué hacen `extract` y `validate` en B2? | Esqueleto: todo a `revision`, sin escribir datos. `deliver` llega en B5 con el CSV | Dejar B2 sin pasos y unirlo con B3: la orquestación no se probaría sola |
| D6 | ¿Qué aviso hay al fallar? | ntfy opcional con `NTFY_URL`; sin esa variable, solo log. Sin coste | Solo log hasta el panel de B5, aplazando parte del criterio de la spec 001 |

### Diferencias detectadas
| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Número de fallos | Doc vivo: reintentos a 1, 5 y 30 min, «después del tercero» | Spec 001: «tres fallos seguidos» | D2 |
| Dónde se reintenta | Doc vivo, workflow C: paso del propio workflow | ADR-0001: cola en Supabase | D3 |
| Contenido del fallo | Doc vivo: «nodo, mensaje e intento» | Constitución §5.4: sin datos personales | D3 |
| Rutas | Doc vivo: `/steps/*`, `/executions/{id}/failed` | AGENTS: `app/api/**`, luego `/api/steps/*` | Se sigue AGENTS; se anota en el doc vivo |

## Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | El Error Trigger no recibe los datos de entrada | Verified (T2) | Plan B aplicado en REQ-B2-13 |
| R2 | Importar y publicar sin editor en n8n 2.46.2 | Verified en npm (T2); pendiente en Docker (T9) | Secuencia en `docs/qa/2026-11-06-t2-n8n.md` |
| R3 | Un intervalo de sondeo corto genera muchas invocaciones cuando la API esté en Vercel | Pending | Sondeo de 10 s en dev; fijar el valor de producción antes de desplegar (decidir con D1) |

---
© 2026 VIDAL ECOSYSTEM.
