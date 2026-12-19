# QA de cierres · Spec 012 (segunda revisión independiente)

- **Revisor:** segundo agente independiente (`qa` + `security`). No redactó la spec ni hizo la primera QA. Sin cambios en spec, plan, tasks ni código; sin commit.
- **Fecha:** 2026-12-18. **Rama:** `docs/fase-a-specs-010-013`.
- **Método:** lectura de `qa-especificacion.md`, `spec.md` (revisada), `plan.md`, `tasks.md` y del código citado; simulación a mano del algoritmo de estado. Nada se ejecutó. `docs.n8n.io` no consultado: **todo lo que afecta a n8n 2.46.2 es Unknown**.

## Veredicto: **APTO CON CAMBIOS**
Los 18 hallazgos tienen respuesta real en la spec; ninguno es «cierre falso». Pero el bloqueante H-01 queda **cerrado parcial**: el algoritmo termina en los tres casos pedidos, pero tiene huecos que reabren duplicados o pérdida (ejecuciones solapadas, persistencia del estado, `Message-ID` ausente, cuarentena demasiado agresiva y un «ciclo» que presupone sondeo). Son corregibles en la spec; no exigen otra vuelta de diseño.

## 1. Tabla hallazgo → estado real
| Hallazgo | Estado | Evidencia (archivo:línea) y matiz |
|---|---|---|
| H-01 | **Cerrado parcial** | `spec.md:78-88` (REQ-07/08), `:169-172` (REQ-24), `:61-63` (REQ-04). Cierra los 3 casos (ver §2a). Huecos N-01 a N-05 |
| H-02 | **Cerrado** | `spec.md:56-58,69`. Cuadra con el código: la firma depende de `ts` en segundos (`lib/webhook/verify.ts:13-15`); `webhook_gate` inserta el hash antes del límite y devuelve `replay` (`document_intake.sql:137-143`); la ruta responde 401 igual que firma mala (`route.ts:48,57`). Espera ≥ 1,1 s ⇒ `ts` distinto ⇒ firma distinta; el dedupe por SHA-256 es el que de verdad evita el 401. Matiz: solo dentro de un correo y un ciclo (N-09) |
| H-03 | **Cerrado en la spec** (viabilidad técnica Unknown) | `spec.md:72-75` (REQ-06), `:144-147` (REQ-19), `:244-268` (D1). Reformulado como mecanismo a demostrar en T1; REQ-06 ya no dice «credencial». Pero REQ-12 y REQ-22 presuponen (a) (N-07) |
| H-04 | **Cerrado** | `spec.md:47-49`. El CA sigue siendo estructural, pero la limitación está reconocida y asignada a T1 (R13) |
| H-05 | **Cerrado parcial** | `spec.md:118-122` (ajustes por workflow, 72 h, backup 7 días). El CA e2e de REQ-06 («buscar el secreto en ejecuciones») es **vacuo** con `saveDataErrorExecution: none` (N-06) |
| H-06 | **Cerrado** | `spec.md:96-107`: parseo de `From`, dominio completo, modo estricto con `authserv-id`, casos de prueba. Menor N-12 |
| H-07 | **Cerrado parcial** | `spec.md:154-158`. Opcionales, inactivo, regresión: bien. Choca con `tests/unit/n8n-workflows.test.ts:46-48` (N-08) |
| H-08 | **Cerrado parcial** | `spec.md:129-137`: `imap_auth_failed` añadido; REQ-17 marcado provisional. Persisten N-05 (ciclo) y N-10 (aviso por C sin el código) |
| H-09 | **Cerrado** | `spec.md:89-90`. Hash SHA-256, acotado a 1 000. Falta la regla de expulsión (N-03) |
| H-10 | **Cerrado** | `spec.md:132` (descartes contados, documentados) |
| H-11 | **Cerrado** | `spec.md:63` (bytes decodificados, MiB entero) |
| H-12 | **Cerrado** | `spec.md:204`, D6 `:251` (coste «Webhook» asumido) |
| H-13 | **Cerrado** | `spec.md:196,276`. Sin migración con D6-a; contradicción ADR-0012 §2 / AGENTS regla 5 señalada, no resuelta (verificada: `AGENTS.md:10`) |
| H-14 | **Cerrado** | `spec.md:141,216` (T1 fija el tope de bytes por ciclo) |
| H-15 | **Cerrado parcial** | REQ-09 y -15 marcados documentales (`:92,124`). REQ-12 CA (`:110`) presupone la firma en un nodo de n8n (N-07) |
| H-16 | **Cerrado parcial** | Reorden T1→puerta D1 hecho (`plan.md:32-36`). T1 sigue mezclando 4 spikes y depende de T2 (N-11) |
| H-17 | **Cerrado** | `spec.md:280`, solo documental |
| H-18 | **Cerrado** | `spec.md:147` |

## 2. Puntos críticos

### a) H-01: simulación a mano (estados `pendiente`/`entregado`/`rechazado`/`descartado`/`cuarentena`)
- **Caso 1, adjunto grande (4,5 MB) + válido, mismo correo.** Ciclo 1: el grande supera el tope ⇒ `cuarentena` (REQ-04) y `quarantined` por C; el válido ⇒ 202 ⇒ `entregado`; ambos terminales ⇒ correo leído (REQ-07) ⇒ no se vuelve a tocar. **Termina, sin duplicado ni bucle.** Condición: que el error deliberado para avisar por C no corte la ejecución antes de entregar el válido ni antes de escribir el estado; la spec no fija ese orden (N-04).
- **Caso 2, 5xx persistente.** Intentos 1 a 5 (uno por ciclo), el contador sube; en el 5.º fallo ⇒ `cuarentena` ⇒ correo leído. **Termina**, con ≤5 peticiones, sin superar 60/min. Pero los 5 ciclos son ~5 minutos: una caída de la app o de Supabase de 5 min, o una fuente desactivada o un secreto rotado (`spec.md:219`), pone **toda la cola** en cuarentena, marca los correos leídos y «nada se reentrega automáticamente» (N-02). Además 429 y 401 no están tratados igual en REQ-07, REQ-24 y la tabla de casos límite (N-02).
- **Caso 3, reentrega del mismo correo.** La clave `sha256(Message-ID)+índice` encuentra `entregado` ⇒ no reenvía. **Cumple**, salvo: sin `Message-ID` (opcional en RFC 5322) todos los correos comparten clave y los siguientes se descartarían como ya entregados (N-01); y la ventana entre el 202 y la escritura del estado (REQ-08) solo es «pequeña» si el estado se persiste adjunto a adjunto, cosa **Unknown** (N-03).
- **Carrera entre ejecuciones solapadas:** no está tratada. Con sondeo cada minuto y un `timeout` de 300 s por llamada (`tests/unit/n8n-workflows.test.ts:42`), una entrega colgada solapa con el ciclo siguiente: ambos ven el adjunto `pendiente` y lo entregan dos veces. REQ-08 solo admite duplicado «por fallo de escritura» (N-03).
- **Consistencia de estados:** no hay transición `cuarentena → entregado`, ni estado huérfano si todos son terminales; el correo se marca leído solo con todos terminales. Coherente. Falta la regla de expulsión de las 1 000 entradas: no debe expulsar `pendiente` (reiniciaría su contador).

### b) H-02: cuadra con la ventana de replay y el 401 real
Sí (ver tabla). Observaciones: (1) `webhook_gate` guarda el hash **antes** de comprobar el límite (`:137-151`), así que un 429 o un 500 posterior también «quema» la firma; no importa porque el reintento recalcula `ts` en otro ciclo. (2) Ventana de replay en la base: 10 min (`:137`) frente a 300 s de firma; sin conflicto. (3) La espera ≥ 1,1 s es redundante con el dedupe para cuerpos idénticos, pero inocua.

### c) D1: honestidad y orden
- (a)/(b)/(d) están descritas con honestidad: (a) figura **«No»** en «Cumple §2.3 al pie de la letra» y condicionada a no abrir `$env` global (`spec.md:259,262`); no está sobrevendida. Faltan dos costes de (d): el firmador necesita su propia autenticación frente a n8n (si no, cualquier contenedor de la red pide firmas) y recibe los PDF completos.
- T1 va antes de la puerta y de toda la fase 2 (`plan.md:35`, `tasks.md:66`). Correcto.
- **Presuponen (a)** sin decirlo: REQ-12 CA (`spec.md:110`: «salvo el que calcula… la firma»), REQ-22 CA (`:161`: URL `/api/webhooks/…` en el nodo HTTP de D) y T6/T4. Con (d) el HTTP de D apunta al firmador. Además, `plan.md:7` afirma que (d) cabe en T5-T7 «con ajustes menores», pero ninguna tarea construye, prueba ni pone en `compose.remote.yml` el firmador: en la práctica (d) reabre el plan (N-07).

### d) D inactivo, variables opcionales, regresión de A y C
- D inactivo y variables opcionales: en CA (`spec.md:154-157`) y en T7 (`tasks.md:87`). Regresión de A y C: CA en REQ-21 y REQ-22 y T4. **Cumple**, con la fricción N-08.

### e) Adaptación de `n8n-workflows.test.ts`
El test actual aplica a **todos** los JSON (`:27-44`): credencial `fpCredApi0000001`, `retryOnFail` ausente, `timeout` 300000. REQ-22 lo distingue por tipo (A/C vs D). No debilita A y C **si** la clasificación es una lista fija y no se deduce del contenido. La spec no lo dice (N-08). Y D no debe poder usar la credencial del token de servicio hacia el webhook.

### f) Contradicciones con 010/011/013
Ninguna encontrada. Revisado: 011 y 013 hablan de PDF ≤ 4 MB en Vercel y de webhook/email como entrada; `kind='webhook'` y el rótulo «Webhook» no chocan con ellas. 010 no trata la entrada.

## 3. Hallazgos nuevos
| ID | Sev. | Hallazgo | Cambio sugerido |
|---|---|---|---|
| N-01 | Mayor | `Message-ID` ausente, duplicado o reutilizado por el remitente colisiona la clave de estado (REQ-07) y descarta correos legítimos | Clave = hash(Message-ID si existe y es único, si no UID+UIDVALIDITY) + SHA-256 del adjunto; CA con correo sin `Message-ID` |
| N-02 | Mayor | 5 ciclos ≈ 5 min: una caída breve o una fuente desactivada pone la cola entera en cuarentena y no hay vuelta atrás; 401 y 429 no definidos en REQ-07/24 | Cuarentena por **plazo** (p. ej. ≥ 24 h) y mínimo de intentos; 429 no cuenta; 401 definido (pendiente con aviso, no cuarentena); comando manual de «rescatar cuarentena» en el runbook |
| N-03 | Mayor | Sin exclusión de ejecuciones solapadas ni garantía de cuándo n8n persiste el estado (Unknown). Hay dos fuentes de duplicado más que «fallo de escritura» | REQ nuevo: una sola ejecución a la vez (cerrojo o concurrencia 1, verificado en T1); T1 comprueba cuándo se guarda el estado; CA e2e con entrega colgada |
| N-04 | Mayor | Orden no fijado entre «error deliberado para avisar por C» y «entregar/escribir estado» | Avisar al final del ciclo, tras persistir el estado; CA |
| N-05 | Mayor | «Ciclo» (REQ-03, -18, -24) presupone sondeo; un trigger IDLE no re-emite correos pendientes, y los reintentos no existirían | Declarar que REQ-07/-24 exigen D7 = programación + lectura, o condicionar los CA a lo que T1 verifique |
| N-06 | Menor | CA e2e de REQ-06 vacuo con retención `none` | Ejecutar la búsqueda del secreto con una copia de D con retención activa, y buscar también en logs del contenedor |
| N-07 | Menor | REQ-12/-22 y plan presuponen (a); (d) sin tarea propia | Redactar los CA neutrales; escribir en el plan que (d) y (b) reabren el plan |
| N-08 | Menor | `n8n-workflows.test.ts:46-48` exige que todo JSON esté en `WORKFLOW_IDS`, y REQ-21 hace D condicional; la clasificación A/C vs D no está definida | Lista fija de ficheros con token de servicio; test de que A y C pertenecen a ella; D sin `fpCredApi0000001`; D declara `errorWorkflow` = C (CA ausente); separar `WORKFLOW_IDS` base y opcional |
| N-09 | Menor | Dedupe solo por correo y ciclo; un duplicado `descartado` pierde la trazabilidad si el original va a cuarentena | Documentar; o aplicar dedupe también por estado |
| N-10 | Menor | El aviso por C no lleva el código a un humano: `/api/engine-errors` solo hace `console.error` del nodo y `notifyEngineError` no lo envía (`lib/server/notify.ts`, `app/api/engine-errors/route.ts`). C envía `lastNodeExecuted` como nodo (`errors-c.json`) | Decir en REQ-16 que el código solo está en el log de Vercel; asumirlo (D5 prohíbe tocar la API) |
| N-11 | Menor | T1 necesita el buzón que produce T2; un módulo puro en `n8n/lib/` no entra solo en el JSON (nodo Code sin `require` del repo) | T2 antes de T1 o en paralelo; añadir test de sincronía entre módulo y código embebido |
| N-12 | Menor | `Authentication-Results`: varias cabeceras con el mismo `authserv-id`; el `authserv-id` es público | Solo la cabecera superior; si hay más de una con el id esperado, rechazar |

## 4. Plan y tareas
- 10 tareas, 2 fases, puerta «Vidal decide D1» (`plan.md:33-36`, `tasks.md:66`). Viable salvo N-11 (T1 depende de T2).
- **Agentes (AGENTS.md):** T5 y T2 (`docker/`, `.github/`) marcados con reparto; T7 (`scripts/`) marcado; T6 (`n8n/lib/` fuera de `n8n/workflows/`) marcado en la nota. **Falta marcar T8** (escribe en `scripts/`, fuera del ámbito de `qa` = `tests/**`) y T9 ejecuta pruebas, no solo `docs/SECURITY.md`.
- **Test que falla primero:** T1 (guion), T4, T5, T6, T7, T8, T9 sí; T3 y T10 son documentos (aceptable).
- **Revisor ≠ implementador:** T4/T8 `qa`→`security`; T9 `security`→`qa`; T6/T7 `n8n`→`qa`. Correcto.

### Matriz REQ → tarea (según `tasks.md`)
| REQ | Tareas | Observación |
|---|---|---|
| 01 | T1, T4, T6 | |
| 02 | T4, T6 | sin e2e en T8 aunque REQ-23 lo cubre |
| 03 | T4, T6, T8 | |
| 04 | T4, T6 | T8 solo cita 24 |
| 05 | T4, T6, T8 | |
| 06 | T1, T4, T6, T9 | e2e de la búsqueda no está en T8 |
| 07, 08 | T1, T4, T6, T8 | |
| 09 | T10 | documental |
| 10, 11 | T4, T6, T8 | |
| 12 | **T6** | **sin test en T4** |
| 13 | T6, T9 | **sin test en T4 ni T8**, aunque tiene CA e2e |
| 14 | T1, T6, T9 | cubierto por REQ-22 en T4 |
| 15 | T9, T10 | documental |
| 16 | T1, T4, T6 | |
| 17, 18 | T1, T6, T8 | sin test unitario en T4 |
| 19 | T1, T6 | **sin test** (CA «dos instancias») |
| 20 | T2, T5 | |
| 21 | T4, T7 | |
| 22 | T4 | |
| 23 | T8 | |
| 24 | T4, T6, T8 | |
Huérfanos: ninguno; sin tarea que los pruebe: REQ-12, -13, -19.

## 5. Seguridad y nDSG
- **Ejecuciones y retención:** por workflow, `none`, en CA estructural (`spec.md:119,121`). Unknown si `errorWorkflow` conserva id de ejecución con `none`. Backup 7 días copia estado y hashes (H13): documentado.
- **Hash de `Message-ID`:** seudónimo, no anónimo; aceptable y documentado; falta expulsión (N-03).
- **Logs:** REQ-14 correcto en la spec; los logs del contenedor n8n no están cubiertos (N-06).
- **Allowlist y DMARC:** bien cerrados (H-06) salvo N-12; la allowlist son datos personales y va fuera del JSON.
- **PDF malicioso:** D solo comprueba `%PDF-` y calcula hash y firma; la app lo lee con `pdfjs` (R6, riesgo residual asumido).
- **§4.3:** D nunca envía correo: coherente.

## 6. Verified / Unknown
- **Verified (leído en el repo):** ruta del webhook (401 para replay, 429, 413/415), `verify.ts`, `webhook_gate`, test de estructura `:27-48`, `WORKFLOW_IDS` y esquema de tokens en `n8n-bootstrap.mts`, `errors-c.json` y `notify.ts`, constitución §2.3, AGENTS (ámbitos), ausencia de contradicción con 010/011/013. No se recontaron todas las líneas de `lib/env.ts`.
- **Unknown:** todo el comportamiento de n8n 2.46.2 (IMAP IDLE o sondeo, marcado leído, persistencia del estado estático, `$env`/`$vars`, `crypto`, retención y `errorWorkflow` con `none`, concurrencia), GreenMail (variables, licencia, RAM). Nada ejecutado.

---
© 2026 VIDAL ECOSYSTEM.
