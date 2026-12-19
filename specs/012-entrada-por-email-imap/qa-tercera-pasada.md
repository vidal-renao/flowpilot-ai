# QA tercera pasada · Spec 012 (cambios que cierran la 2.ª revisión)

- **Revisor:** tercer agente independiente (`qa` + `security`). No redactó la spec ni hizo las revisiones anteriores. Sin cambios en spec, plan, tasks, código ni otros `qa-*.md`; sin commit.
- **Fecha:** 2026-12-18. **Rama:** `docs/fase-a-specs-010-013`. **Alcance:** `git diff 6bc8eb7 81d1da4 -- specs/012-entrada-por-email-imap/` (spec, plan, tasks), contrastado con `qa-cierres.md` (N-01…N-12) y no con el mensaje de commit.
- **Método:** lectura + simulación a mano. Nada ejecutado. Del código solo se confirma lo leído (`route.ts`, `document_intake.sql`, `notify.ts`, `orchestration.ts`, `errors-c.json`, `n8n-workflows.test.ts`, `n8n-bootstrap.mts`). `docs.n8n.io` no consultado: **todo lo de n8n 2.46.2 es Unknown**.

## Veredicto: **APTO CON CAMBIOS**
Ningún N-xx es «cierre falso» y los 12 tienen texto real. Pero el núcleo (N-02/N-03) queda **parcial**: el algoritmo termina en los 6 casos pedidos sin duplicados fuera de las fuentes admitidas, pero tiene 5 huecos Mayores (cerrojo sin latido, plazo de 24 h que se reinicia mal tras pausas, regla de «3 adjuntos» incompatible con el modo «un adjunto por ejecución» y capaz de dejar la cola sin terminar, descarga repetida de adjuntos en espera y un CA de REQ-012-26 inalcanzable). Son cambios de texto, sin otra vuelta de diseño.

## 1. N-xx → estado real
| N | Estado | Evidencia (archivo:línea) |
|---|---|---|
| N-01 | **Cerrado** (resto menor F-08) | `spec.md:80` clave = identidad + índice + SHA-256; CA sin `Message-ID` en `:88`; caso límite `:240`. «Único dentro del buzón» no es decidible sin recorrerlo: en la práctica solo se comprueba contra el estado |
| N-02 | **Parcial** | `spec.md:83-86,184-191`: 429/401/plazo/caída/rescate definidos. Pero ver F-02, F-03, F-05 (plazo mal reiniciado, starvation, CA de rescate inalcanzable) |
| N-03 | **Parcial** | `spec.md:97,193-197` (REQ-25 con CA e2e). Cerrojo «mayor que el timeout de 300 s» no cubre una pasada de hasta 10 × 301 s (F-01); falta la 5.ª fuente de duplicado (F-06) |
| N-04 | **Parcial** | `spec.md:145`: orden fijado en texto, **sin CA** y sin caso en REQ-23 (`:181`). Depende de R14 (persistir en ejecución con error deliberado, Unknown) (F-10) |
| N-05 | **Cerrado** | `spec.md:8` (vocabulario «pasada»), `:92` (barrido obligatorio), D7 `:286`, REQ-17/18 sin «ciclo». Efecto colateral: F-04 |
| N-06 | **Cerrado** | `spec.md:75`: copia con retención + logs del contenedor; vuelve a no ser vacuo |
| N-07 | **Cerrado** | `spec.md:120-121,176,280`, `plan.md:7-9`: CA neutrales y (d)/(b) reabren como 012-bis. Ninguna tarea de fase 2 queda sin marcar como válida solo con (a) (ver §3) |
| N-08 | **Cerrado** | `spec.md:171,175-178`. Coherente con `n8n-workflows.test.ts:27-48` (hoy ese test exige credencial y `WORKFLOW_IDS` a todo JSON; `n8n-bootstrap.mts:15` solo lista A y C). La lista fija evita deducir el tipo del contenido |
| N-09 | **Parcial** | `spec.md:81,243` documenta. Pero REQ-05 CA (`:70`), caso límite (`:243`) y REQ-23 (`:181`) dicen «un solo envío» también entre dos correos en ráfaga, y REQ-07 (`:81`) y REQ-08 (4) (`:97`) lo limitan a un correo y admiten el reenvío (F-07) |
| N-10 | **Cerrado como limitación** | `spec.md:144`. Verificado: `notify.ts:27-29` no envía el nodo; `app/api/engine-errors/route.ts:13-14` solo lo registra. Resto: C solo transmite `lastNodeExecuted` (`errors-c.json:37`), así que va **un** código por pasada (F-09) |
| N-11 | **Cerrado** | `tasks.md` T1→T2→T3; sincronía en `spec.md:267` y T4. T2 solo necesita el buzón de T1 y la imagen n8n ya en `compose.dev.yml` |
| N-12 | **Cerrado** | `spec.md:115-116`. Es conservador: puede rechazar correos legítimos que pasen dos veces por el mismo proveedor (modo estricto); documentar en el runbook |

Referencias cruzadas: la tabla `spec.md:322-334` fusiona «N-07 y N-08» en una fila y asigna a N-07 el contenido de N-08; el contenido de N-07 de `qa-cierres.md` figura sin ID en otra fila. `spec.md:127` cita «N-12 de cobertura», que en `qa-cierres.md` es `Authentication-Results` (F-15). Sin efecto funcional.

## 2. Simulación a mano del algoritmo (identidad, 429 sin intento, 401 pausa, cuarentena 5 + 24 h, 3 adjuntos = caída)
Cadencia asumida: 1 pasada/min. Esperas por adjunto 1, 2, 4, 8, 16, 32, 60 min ⇒ 5.º intento a ~15 min y ~30 intentos en 24 h.

| Caso | Resultado simulado | ¿Termina, sin duplicado, sin bucle? |
|---|---|---|
| (i) Correo sin `Message-ID` | Identidad = `UIDVALIDITY+UID`; clave incluye SHA-256 ⇒ dos correos sin él con PDF distintos se entregan; el mismo reentregado cae en `entregado`. Si luego un correo con `Message-ID` M ya figura con otro SHA-256, se re-clasifica en UID. **Fallo latente:** el nivel de identidad no se guarda; si el correo original M se expulsa del estado, el segundo (aún `pendiente`) se recalcula con la clave de nivel 1 y se reentrega (F-08) | Sí, salvo F-08 |
| (ii) App caída 3 min, 20 adjuntos | Pasada 1: fallan a1, a2, a3 ⇒ «caída de app», se detiene **sin contar**. Reintento de pasada con espera creciente (no definida, ver F-03). Al volver, 10 + 10 en dos pasadas ≈ 22 s de esperas. Sin cuarentena. **Pero:** para no contar a1 y a2 hay que contar los fallos al **final** de la pasada, y REQ-25 persiste «tras cada adjunto entregado»: debe decir que los fallos no se persisten hasta el cierre. Si T2 obliga a «un adjunto por ejecución», la regla de 3 no se puede evaluar dentro de una ejecución | Sí, con F-03 |
| (iii) Fuente desactivada horas y reactivada | `route.ts:27` ⇒ 401. 3 pasadas ⇒ pausa + aviso; sondeo cada 15 min, sin contar. Al reactivar, el sondeo recibe 202 y se reanuda; ningún adjunto va a cuarentena (REQ-07 `:85`). **Huecos:** (a) no se dice que la pasada se corta al primer 401 (si no, 10 peticiones 401 por pasada); (b) el aviso se repetiría cada 15 min (F-09); (c) si el adjunto ya tenía **un** fallo contado antes de la pausa, el plazo de 24 h sigue corriendo durante la pausa y, al volver, 4 fallos rápidos (1+2+4+8 min) alcanzan «5 intentos y 24 h» en ~15 min: cuarentena injusta (F-02). (d) REQ-26 (`:201`) pide un CA con «cuarentena por fuente desactivada» que REQ-07 prohíbe: inalcanzable (F-05) | Termina; cuarentena injusta posible (F-02) |
| (iv) Dos PDF idénticos en un correo | idx0 se entrega; idx1 `descartado` por SHA-256 (sin espera). La clave incluye idx ⇒ tras reentrega ambos terminales, correo leído. Si idx0 va a cuarentena (tope), idx1 se descarta como duplicado; se rescata con el original (`:243`) | Sí. El orden «tamaño antes que duplicado» no está fijado (sin consecuencia) |
| (v) Reentrega tras reinicio de n8n a mitad de pasada | Con persistencia por adjunto, a1 `entregado` se omite; a2, enviado pero no persistido, se reenvía (fuente 1 de `:97`, la absorbe `duplicate`). El cerrojo queda tomado por la pasada muerta hasta su caducidad; si la caducidad es la larga que F-01 exige, **la entrada se bloquea** hasta que caduque; con latido renovable no hay problema | Sí; sin duplicado fuera de la lista (la pérdida de respuesta tras 202 no figura en ella, F-06) |
| (vi) Adjunto > 4 MB + uno válido | El grande ⇒ `cuarentena` (sin petición), el válido ⇒ 202, ambos terminales ⇒ leído, aviso al final tras persistir (`:145`). **Condición:** el aviso por error deliberado debe poder persistir el estado (R14) | Sí |

**Coherencia de valores.** 1,1 s ⇒ ≤ 54 envíos/min (< 60/min) y tope 10/pasada ⇒ ≤ 10/min con una pasada/min: D por sí sola no provoca 429 y `webhook_gate` cuenta también los rechazos (`document_intake.sql:137-151`). **Los «5 intentos» nunca atan:** con esas esperas se alcanzan en ~15 min y el que manda es el plazo de 24 h; dejar «5» documentado como cota decorativa o quitarlo (R16). La regla «3 adjuntos = caída» **no es necesaria para proteger de caídas < 24 h** (ya lo hace el plazo); solo aporta contra caídas > 24 h con ≥ 3 adjuntos y a cambio introduce F-03.
**Carrera con REQ-25:** un `timeout` de 300 s por llamada (`n8n-workflows.test.ts:42`) y 10 adjuntos dan hasta ~50 min por pasada; una caída por *timeout* (no por rechazo rápido) tarda 3 × 300 s ≈ 15 min en declararse.

## 3. D1, tareas y orden
- **REQ-012-12 y -22 neutrales:** sí (`spec.md:120-121,176`); el test de D «acepta solo uno de los dos destinos según la decisión registrada» es viable porque T4 ocurre tras la puerta.
- **Opción (d)/(b) reabre el plan sin tareas incoherentes:** sí; `plan.md:7-9`, `tasks.md:5,45`, `spec.md:280,300`. Sin embargo T6 y T7 siguen redactadas para (a) (T7 «credenciales de D»; ninguna tarea toca `compose` para llevar el secreto, F-13), cosa que el plan ya declara («se reescriben en 012-bis»).
- **Orden T1→T2→T3:** correcto. T1 produce el buzón; T2 usa buzón y la imagen n8n de `compose.dev.yml`; T3 resume. Sin dependencia inversa. No hay columna de dependencias en fase 2 (T9 necesita el arnés de T8; T8 necesita T5, T6 y T7) (F-13).

## 4. Hallazgos nuevos
| ID | Sev. | Hallazgo | Cambio concreto |
|---|---|---|---|
| F-01 | **Mayor** | REQ-25 `:194`: cerrojo con «caducidad mayor que el timeout de 300 s». Una pasada válida dura hasta 10 × (300 + 1,1) s; si el cerrojo caduca a mitad, una segunda pasada ve `pendiente` y duplica | El cerrojo **se renueva tras cada adjunto** (latido) con TTL ≥ 300 s + margen; CA e2e: pasada de 5 adjuntos con respuesta de 90 s cada uno y segunda pasada lanzada a los 6 min no solapa; reinicio con cerrojo tomado se recupera dentro de ese TTL |
| F-02 | **Mayor** | Plazo de 24 h «desde su primer fallo» (`:184`) sigue corriendo durante 401, 429 y caída sin contar; al volver, 4 fallos rápidos bastan para cuarentena | Reiniciar la marca de «primer fallo» y el contador cuando el adjunto atraviesa una pausa o una caída sin contar; o medir el plazo en tiempo de pasadas que sí contaron. CA: fallo, pausa 30 h, reanudación, 4 fallos: no hay cuarentena |
| F-03 | **Mayor** | Regla de 3 adjuntos (`:186`): (1) obliga a persistir los fallos solo al cierre de la pasada, en choque con «persistir tras cada adjunto» (`:193`); (2) con «un adjunto por ejecución» (`:194`) no se puede evaluar; (3) si ≥ 3 adjuntos fallan por su propio contenido, la pasada se detiene sin contar y los válidos tras ellos no se entregan jamás ni se cuarentenan (no termina); (4) la espera de pasada «creciente» no tiene estado ni techo | O se elimina la regla (el plazo ya protege < 24 h), o se define: contabilidad al cierre; ventana temporal en el estado en vez de «misma pasada»; la «caída» caduca a las 24 h y entonces se cuenta; seguir con el siguiente adjunto tras un fallo en vez de cortar |
| F-04 | **Mayor** | La clave incluye el SHA-256 del contenido (`:80`), así que cada pasada descarga completos los correos no leídos, incluidos adjuntos en espera de 60 min o en pausa por 401: un PDF de 4 MB ≈ 5,7 GB/día de lectura IMAP y presión de memoria (R13) | Guardar en el estado, por correo, la lista de SHA-256 y el próximo vencimiento; no pedir cuerpo ni adjuntos si ninguno está vencido (solo UID y cabeceras); CA e2e que cuente bytes descargados con un adjunto en espera |
| F-05 | **Mayor** | REQ-26 CA (`:201`) exige un adjunto «en cuarentena por fuente desactivada», que REQ-07 prohíbe. Además el mecanismo de rescate (editar el estado de n8n) es Unknown sin plan B, y la pausa se reanuda sola con el sondeo (`:85`) y también «a mano» (`:199`) | Cambiar el CA: caso (a) cuarentena por tamaño tras subir el tope; caso (b) pausa por 401 que se reanuda sola. Aclarar si la reanudación es manual o automática. Si T2 muestra que el estado no se puede editar, plan B: parámetro de ejecución manual «rescatar» |
| F-06 | Menor | Pérdida de respuesta (timeout o corte tras haberse guardado el documento) es una fuente de duplicado más, no listada en REQ-08 (`:97`) | Añadirla; se reintenta por diseño y la absorbe `duplicate` |
| F-07 | Menor | Dedupe por SHA-256: REQ-05 (`:70`), caso límite (`:243`) y REQ-23 dicen «un solo envío» también entre correos en ráfaga; REQ-07 y REQ-08 (4) dicen lo contrario. Además el SHA-256 distinto ya garantiza firma distinta por la espera de 1,1 s | Definir un solo ámbito (solo dentro del correo) y quitar «en ráfaga» de CA y REQ-23, o aceptar que dos correos distintos de remitentes distintos con el mismo PDF se fusionan |
| F-08 | Menor | El nivel de identidad (Message-ID, UID, cabeceras) no se guarda con la entrada; la expulsión de otra entrada puede cambiar la clave de un correo `pendiente` | Guardar el nivel con la entrada; «único» = único en el estado; añadir CA |
| F-09 | Menor | Avisos: un 401 persistente avisaría cada 15 min; cuarentena sin marca «avisado una vez»; `lastNodeExecuted` solo envía un código por pasada | Marca de aviso por transición; prioridad de códigos cuando coinciden varios |
| F-10 | Menor | N-04 sin CA ni caso e2e | CA y caso en REQ-23: fallo del aviso no corta entregas; el estado persiste aunque la ejecución termine con error |
| F-11 | Menor | Rescate manual mientras corre una pasada: gana el último en escribir | Runbook: pausar o desactivar D antes de editar el estado |
| F-12 | Menor | ADR-0008 (`:4` de «Decisión» y consecuencia «la política de reintentos vive en un solo sitio») choca con los reintentos y la cuarentena de D; no figura en «Diferencias detectadas» | Añadir fila y justificarlo en el ADR de T10 (reintento de entrada, previo a toda ejecución) |
| F-13 | Menor | Tareas: T7 no incluye `docker/.env.example`, `docker/README.md` ni README (regla 6 del `CLAUDE.md` del ecosistema: variables nuevas); el aprovisionamiento del secreto (REQ-06/19) no lo cubre ninguna tarea de `compose`; T1, T2 y T3 escriben `docs/qa/` y T8 `package.json` sin marca (*) coherente; T4 no lista REQ-06 ni -14 (aunque REQ-22 los cubre); T6 no lista REQ-22; sin columna de dependencias | Añadir archivos a T7/T10; una línea en T5 o T7 para variables de entorno de `compose`; marcar (*); añadir dependencias T5/T6/T7→T8→T9 |
| F-14 | Menor (nDSG) | Búsqueda del secreto no es suficiente: falta un **canario de datos personales** (asunto, remitente y nombre de adjunto sintéticos) en la tabla de ejecuciones, logs del contenedor y estado; el estado (hashes) no tiene plazo en el tiempo (solo tope de 1 000), y CLAUDE.md exige «retención definida» en ADR; hash sin sal | Ampliar REQ-06/14 y T9; documentar plazo en el ADR de T10; valorar HMAC con sal propia de la instancia |
| F-15 | Menor | Referencias N-xx erróneas (`spec.md:127`, `:322-334`) | Corregir |

Sin contradicciones nuevas con 010/011/013 (011 y 013 solo citan PDF ≤ 4 MB y webhook/email como entrada) ni con ADR-0007 (firma, replay), ADR-0012 (sin migración con D6-a) o constitución §2.3 (D1 sigue abierta, bien señalada) y §4.4. Con §4.3: D no envía correo.

## 5. Matriz REQ → tarea (según `tasks.md:34-45`)
| REQ | Tareas | Observación |
|---|---|---|
| 01 | T2, T4, T6 | |
| 02 | T4, T6, T8 | |
| 03, 04, 05 | T4, T6, T8 | |
| 06 | T2, T6, T9 | test estructural vía REQ-22 (T4); aprovisionamiento sin tarea de compose (F-13) |
| 07, 08 | T2, T4, T6, T8 | |
| 09 | T10 | documental |
| 10, 11 | T4, T6, T8 | |
| 12 | T4, T6 | |
| 13 | T4, T6, T8, T9 | |
| 14 | T2, T6, T9 | estructura vía REQ-22 |
| 15 | T2, T9, T10 | documental |
| 16 | T2, T4, T6 | N-04 sin e2e (F-10) |
| 17, 18 | T2, T4, T6, T8 | |
| 19 | T2, T4, T6 | |
| 20 | T1, T5 | |
| 21 | T4, T7 | |
| 22 | T4 | T6 lo cumple por T4 |
| 23 | T8 | |
| 24 | T4, T6, T8 | |
| 25 | T2, T4, T6, T8 | |
| 26 | T2, T4, T6, T8, T10 | CA inalcanzable (F-05) |
Huérfanos: ninguno. Fase 1 = 3 tareas, fase 2 = 7 (≤ 10 por fase). Revisor ≠ implementador en las 10 (T6 la revisa `qa`, que escribió T4; aceptable). Marcas (*): T1, T5, T6, T7, T8 coherentes con `AGENTS.md`; faltan las de F-13.

## 6. Verified / Unknown
- **Verified (leído):** `route.ts:15,27,37,48,56-57` (401 para fuente inactiva, firma mala y replay; 429 con `retry-after: 60`), `document_intake.sql:123-150` (`inactive`/`replay`/`rate_limited`; el hash se guarda antes del límite), `n8n-workflows.test.ts:27-48`, `n8n-bootstrap.mts:15`, `notify.ts:27-29`, `orchestration.ts:8,19-23`, `errors-c.json:37`, `AGENTS.md` (ámbitos).
- **Unknown:** todo el comportamiento de n8n 2.46.2 (nodo IMAP, persistencia del estado estático y en ejecuciones con error, concurrencia, retención con `errorWorkflow`, edición del estado, `$env`/crypto), GreenMail. Las simulaciones son sobre el texto de la spec, no sobre n8n.

---
© 2026 VIDAL ECOSYSTEM.
