# ADR-0008 · Orquestación: cola, reintentos y tokens de servicio

- **Estado:** Aceptado
- **Fecha:** 2026-11-06
- **Decide:** Vidal Reñao Lopelo

## Contexto
ADR-0001 fija que n8n encadena pasos y que la API guarda y valida, pero faltaba concretar cómo sale un trabajo de la cola, quién reintenta y qué se guarda de un fallo. El doc vivo, la spec 001 y la constitución no coincidían en esos puntos. Detalle en `specs/002-orquestacion-n8n/`.

## Decisión
1. **Worker por la API.** El worker reclama y libera trabajos por HTTP y no recibe credenciales de base de datos.
2. **Tres tokens:** `FLOWPILOT_SERVICE_TOKEN` (n8n → API), `FLOWPILOT_WORKER_TOKEN` (worker → API) y `N8N_TRIGGER_TOKEN` (worker → n8n). Cada uno solo abre sus rutas.
3. **Cuatro intentos:** el inicial y 3 reintentos, a 1, 5 y 30 minutos. Agotados, estados `failed` y `fallido`.
4. **Reintenta la cola.** n8n solo avisa del fallo, sin reintentos en sus nodos. Si n8n no responde, no se consume intento.
5. **Del fallo se guardan nodo y código de una lista fija.** Nunca el mensaje de n8n, que podría llevar datos personales.
6. **Al llegar a revisión:** ejecución `completado` y documento `revision`.
7. **En B2, `extract` y `validate` son esqueleto:** todo va a `revision` sin escribir datos. `deliver` llega en B5 con el CSV.
8. **Aviso de fallo:** ntfy opcional con `NTFY_URL`, solo con ids y código. Sin esa variable, log.

## Consecuencias
- (+) n8n y el worker no tienen acceso a la base ni claves de IA.
- (+) Una caída de n8n no agota intentos ni pierde trabajos.
- (+) La política de reintentos vive en un solo sitio.
- (−) El sondeo genera llamadas a la API. El intervalo fijo de 10 s materializó este riesgo en producción; Spec 007 lo mitiga con backoff de inactividad de 20, 40 y 60 s, manteniendo 10 s cuando hay trabajo.
- (−) Tres tokens que rotar; el runbook de T10 lo cubre.
- (−) Sin el mensaje de error, depurar exige consultar la ejecución en n8n.

## Alternativas descartadas
- Worker con Postgres directo: exige un rol nuevo en el proyecto compartido.
- Tres intentos: la espera de 30 minutos no se usaría nunca.
- Reintentos dentro de n8n: se pierde la cola como fuente única y se perderían al reiniciar el motor.
- Estado `en_revision` en la ejecución: más migración sin beneficio en fase 1.

---
© 2026 VIDAL ECOSYSTEM.
