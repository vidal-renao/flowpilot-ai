# QA de especificación · Spec 012 (Entrada por email, IMAP en n8n)

- **Revisor:** agente independiente (`qa` + `security`). No redactó la spec.
- **Fecha:** 2026-12-18. **Rama:** `docs/fase-a-specs-010-013`. Sin cambios en spec ni código.
- **Método:** lectura de la spec y de las fuentes que cita; contraste con Docker Hub y GitHub (alcanzables); `docs.n8n.io` **no alcanzable** desde esta sesión (proxy 403), por lo que todo lo que afecta al comportamiento de n8n 2.46.2 queda **Unknown** salvo que se indique. Nada se ejecutó.

## Veredicto: **APTO CON CAMBIOS**
La spec es honesta con sus Unknown y está bien razonada. Pero tiene un defecto de diseño que contradice su propio criterio de aceptación (bucle de reentregas, H-01), un choque con la replay-protection no tratado (H-02) y la premisa de D1 (firmar sin secreto en el JSON) es más débil de lo que se presenta (H-03). No debe pasar a plan sin corregir los bloqueantes; el spike T1 debe ir **antes** de aprobar D1.

## 1. Citas `archivo:línea`
Verificadas (leídas): `constitution.md:14` (§2.3 literal) · `tests/unit/n8n-workflows.test.ts:29` y `:38-43` · `lib/intake.ts:26-51` y `:48` · `lib/env.ts:63,68` · `lib/server/orchestration.ts:8` · `lib/webhook/verify.ts:25-49` · `route.ts:17-19,22-27,30,40-48,59-64,66` · `document_intake.sql:23,54,137-151,322` · `validation.sql:69` · `ADR-0001:13` · `ADR-0007:11-12` · `ADR-0008:12,14-15,21` · `pdf-text.ts:46,50-56` · `MEMORY.md:78` · `compose.dev.yml:28-29` · `compose.remote.yml:38` · `n8n-bootstrap.mts:15` · `ci.yml` job `compose` (líneas 78-102) · `SECURITY.md` A3/A4.
Imprecisas (Menor): `route.ts:55-57` (55 es el 500; el 429 está en 56) · `service-auth.ts:29` (es `isAuthorized`, no prueba «H6: sin claves de IA ni de base»; la prueba real es ADR-0008:21) · `n8n-bootstrap.mts:37,43` no comprobadas línea a línea (credenciales ahí, coherente).
Fallidas: ninguna.

## 2. Constitución §2.3 vs firma HMAC en n8n
**Planteamiento:** correcto en lo esencial, algo exagerado como «choque». §2.3 enumera «claves de IA, de CRM y `service_role`» y luego dice «n8n nunca recibe claves». El secreto de webhook de una fuente no está en la lista, pero ADR-0001:13 lo generaliza («nunca recibe claves») y ADR-0007 lo define como secreto que solo vive cifrado en la app. Es una **ambigüedad que un ADR resuelve**; la spec acierta al pedir ADR y decisión de Vidal. Sugiero redactarlo como «aclaración de §2.3 acotada a secretos de fuente de un solo espacio», no como excepción genérica.

**Viabilidad técnica (Unknown, razonada):**
- La spec habla de «credencial/variable» y «nodo Crypto». Mi conocimiento de n8n (no verificado aquí): ni Crypto ni Code ni HTTP Request pueden leer el valor de una *credencial* para calcular un HMAC. Las vías reales son `$env`, `$vars` (variables, posiblemente de pago) o un valor literal (prohibido por REQ-012-06). **«Credencial» como vehículo del secreto de firma probablemente no existe.**
- En n8n 2.x el acceso a `$env` desde nodos está bloqueado por defecto (`N8N_BLOCK_ENV_ACCESS_IN_NODE`, Unknown el valor exacto en 2.46.2). Desbloquearlo expone a **cualquier expresión/Code de cualquier workflow** el resto del entorno del contenedor (`N8N_ENCRYPTION_KEY`, `DB_POSTGRESDB_PASSWORD`, `compose.dev.yml:~36-40`). Eso anula la premisa de «alcance de un solo espacio»: quien edite n8n podría descifrar todas las credenciales. Hay que saber si hay una vía que no abra `$env` global (variable en `$vars`, `*_FILE`, etc.) antes de aceptar (a).
- El nodo Crypto probablemente calcula HMAC sobre *texto*, no sobre bytes de un PDF binario; la firma es sobre `"<ts>."+bytes` (`verify.ts:15-17`). Es probable que haga falta Code node con `crypto`, que exige `NODE_FUNCTION_ALLOW_BUILTIN=crypto` y configuración del task runner (Unknown). Esto añade superficie y debe medirse en T1.
- Que el secreto no salga en ejecuciones guardadas: salida de Crypto/Code solo incluye lo que se emita; el riesgo real es copiar el secreto a un item (Set/Code) y que quede en una ejecución fallida guardada. CA nuevo: ningún nodo emite el secreto en su salida; prueba e2e que busca el secreto en la tabla de ejecuciones de n8n tras un fallo provocado.

**Criterio (decide Vidal):**
- Seguridad (a) ≈ (b) frente a un n8n comprometido: en ambas, n8n ya tiene el token de servicio (A4) y en (a) además el secreto de **una** fuente (A3). La diferencia está en el coste de operar (a) sin abrir `$env`. Si T1 prueba que (a) es posible **sin** desbloquear `$env` global → (a) con ADR de aclaración. Si exige abrirlo → (a) deja de ser aceptable; entonces prefiero la variante **(d) firmador mínimo**: contenedor pequeño (no el `worker/`, sin IMAP) en la red de compose, secreto montado como archivo, que recibe el PDF de n8n y lo reenvía firmado al webhook. Mantiene n8n sin secreto, conserva HMAC/replay/rate-limit, no toca API ni base. Coste: un contenedor y su imagen. (b) queda tercera opción por su migración y por saltarse HMAC.

## 3. nDSG y amenazas
Ver H-04 a H-09. Resumen: el cuerpo del correo **sí** pasa por n8n (el nodo lo parsea entero), las ejecuciones guardadas retienen adjuntos y asuntos, `EXECUTIONS_*` global afectaría a A y C, el backup (`backup-n8n.sh`, 7 días) copia esos datos, y la allowlist/SPF/DKIM tal como están no autentican.

## 4. Buzón de test
**Verified (GitHub/Docker Hub, 2026-12-18):**
- GreenMail: README «supports common mail protocols SMTP, IMAP and POP3». Imagen `greenmail/standalone` existe; etiquetas `2.1.18` (2026-12-13), `2.1.17`, `2.1.16`… y `latest`. Se puede fijar `2.1.18`; comprobar el digest en T1.
- Mailpit: README solo anuncia **POP3** opcional; no menciona IMAP. MailHog: SMTP + API HTTP; sin IMAP en su README.
**Unknown:** variables exactas de GreenMail para crear usuarios y enlazar a `0.0.0.0` dentro del contenedor (de memoria `GREENMAIL_OPTS=-Dgreenmail.setup.test.all -Dgreenmail.hostname=0.0.0.0 -Dgreenmail.users=…`); licencia (Apache-2.0 de memoria, la URL de LICENSE dio 404); consumo de RAM de la JVM.
**Viabilidad del perfil `mail-test`:** viable y sin coste. Notas: n8n alcanza GreenMail por nombre de servicio en la red de compose, no por `127.0.0.1`; el `127.0.0.1` es para el script de pruebas del host. n8n ya tiene `host.docker.internal` para llegar al doble de la app (`compose.dev.yml` extra_hosts). El CI actual (`ci.yml:88`) valida el compose sin perfiles; `docker compose config` no valida servicios de perfil inactivo salvo `--profile mail-test`: añadir esa variante al job.

## 5. Hallazgos

### Bloqueantes
**H-01 · Bucle de reentregas y duplicados sin tope (REQ-012-04, -07, -08, -03).**
Evidencia: REQ-012-04 deja el correo «sin marcar» si un adjunto supera el tope; REQ-012-07 solo marca tras 202/413/415 de **todos** los PDF; REQ-012-08 afirma «como máximo un segundo documento». Un correo con 1 PDF de 4,5 MB + 1 PDF válido (o un 5xx persistente en el PDF 2) reenvía el PDF 1 **cada minuto**: cada ciclo crea un documento duplicado (`lib/intake.ts:26-51` no deduplica, H3) y consume 60/min de la fuente compartida. Tampoco se define qué pasa con los 2 PDF excedentes de `attachment_limit` (¿marcado o no? si no, bucle; si sí, pérdida silenciosa).
Cambio: estado **por adjunto** (Message-ID + índice o SHA-256) en el estático, entrega idempotente adjunto a adjunto; tope de ciclos por correo (p. ej. 5) tras el cual se pone en cuarentena (marca leído + aviso por C con código) en vez de reintentar sin fin; definir destino explícito de `attachment_too_large` y `attachment_limit`; reformular el CA de REQ-012-08 a «ningún adjunto se entrega más de una vez salvo fallo de escritura del estático».

### Mayores
**H-02 · Firma idéntica en envíos del mismo segundo → 401 `replay` (REQ-012-03, -05; caso «adjunto duplicado en un mismo correo»).**
Evidencia: la firma depende de `ts` (segundos) + cuerpo + secreto (`verify.ts:15-17`); `webhook_gate` rechaza firma repetida (`document_intake.sql:137-143`) y la ruta responde 401 (`route.ts:57`). Dos PDF **idénticos** enviados en el mismo segundo (adjunto duplicado, o dos correos con el mismo PDF en ráfaga) producen la misma firma: el segundo recibe 401, que D clasificaría `webhook_unauthorized`. Contradice el caso límite «Se entregan ambos» y el CA de REQ-012-03 «3 firmas distintas» (no se cumple con 3 PDF iguales).
Cambio: D deduplica por SHA-256 dentro de un correo/ciclo (o fuerza ≥1 s entre envíos); añadir caso e2e «mismo PDF dos veces en el mismo segundo»; tratar 401 `replay` como éxito idempotente solo si se sabe que fue replay (la app no distingue 401: no se puede; por eso la deduplicación en D).

**H-03 · REQ-012-06 y REQ-012-19 dependen de `$env`/`$vars` no garantizado, y mezclan credencial/variable.**
Evidencia: REQ-012-19 pide leer host, `sourceId`, remitentes permitidos, tope MB y secreto de «variables de entorno de n8n». Ver §2: `$env` suele estar bloqueado en n8n 2.x y `compose.dev.yml` no define ninguna variable de estas; además la allowlist son direcciones de correo (datos personales) y no deben ir en el JSON versionado. Sin resolver cómo llegan, D no es implementable tal cual.
Cambio: T1 debe cerrar y documentar el mecanismo de configuración (cuál, con qué permisos, qué se expone), antes de D1; reordenar: **T1 → decisión D1 → T2**. Si hace falta un nodo de configuración, que no incluya el secreto. Añadir CA: el secreto no aparece en la salida de ningún nodo ni en la tabla de ejecuciones de n8n tras un fallo provocado.

**H-04 · «Nunca el cuerpo» (REQ-012-01) es parcialmente falso.**
Evidencia: el criterio solo exige que el JSON de D no *referencie* `text`/`html`. Según mi conocimiento del nodo Email Trigger (IMAP) (Unknown, T1): descarga y parsea el mensaje entero (cuerpo incluido) y lo emite en el item; en memoria y, si la ejecución se guarda, en la base de n8n. El CA es verificable pero no protege lo que dice proteger.
Cambio: reformular: «el cuerpo no se usa ni se reenvía; su presencia en memoria/ejecuciones se limita a ‹X›»; T1 comprueba si el nodo permite pedir solo cabeceras/adjuntos (formato «Raw» y descarte inmediato) y se documenta la limitación en nDSG.

**H-05 · Retención de ejecuciones global y sin cifras (REQ-012-14, R8).**
Evidencia: se propone `EXECUTIONS_DATA_SAVE_ON_SUCCESS=none` global. Eso cambia también A y C, cuyo diagnóstico depende de las ejecuciones (ADR-0008 «Consecuencias (−)»). Los fallidos conservan adjuntos y asuntos; el default de n8n de poda es 14 días (Unknown en 2.46.2). `docker/backup-n8n.sh` copia la base de n8n 7 días: los datos personales se replican.
Cambio: usar ajustes **por workflow** en el JSON de D (`saveDataSuccessExecution: none`, `saveDataErrorExecution: none` o con datos mínimos, `saveManualExecutions: false`, `saveExecutionProgress: false`), con test de estructura; si se mantienen ejecuciones fallidas, fijar plazo (p. ej. ≤72 h) y reflejar que el backup lo hereda hasta 7 días; añadir modo de binarios (`N8N_DEFAULT_BINARY_DATA_MODE`) a T1.

**H-06 · SPF/DKIM/DMARC no autentican nada tal como está escrito (REQ-012-10, -11).**
Evidencia: solo `fail` bloquea; cabecera ausente = «desconocido» = se entrega con solo la allowlist, que es falsificable (la spec lo admite). Un phishing con `From` de un proveedor permitido y sin `Authentication-Results` entra. Además: no se exige que la cabecera sea la del servidor receptor (una cabecera `Authentication-Results` inyectada por el remitente se puede añadir; hay que confiar solo en la que lleve el `authserv-id` del propio proveedor); no se tratan `softfail`, `none`, `temperror`; no se define el parseo de `From` (varios remitentes, nombre visible con una dirección permitida: `"a@proveedor.ch" <x@evil.com>`), ni la comparación de dominios (`@proveedor.ch` no debe aceptar `evilproveedor.ch`).
Cambio: modo estricto configurable «exigir `dmarc=pass` del authserv-id esperado» y decidirlo por buzón real (Pending); CA con casos de parseo (display-name falso, dominio sufijo, subdominio, mayúsculas, From múltiple). Reconocer en el runbook que sin modo estricto el flujo de email es de confianza media y que la defensa final es la revisión humana (constitución §4.2).

**H-07 · `n8n:bootstrap` y compatibilidad hacia atrás (REQ-012-21).**
Evidencia: `buildCredentials` valida con un schema `z.object` de dos tokens y falla si faltan (`n8n-bootstrap.mts:~21-30`); `WORKFLOW_IDS` publica todos los listados, y el bootstrap también se usa en remoto (`FLOWPILOT_COMPOSE_FILE`). Si D exige variables IMAP obligatorias, quien no use email (todo entorno actual y el remoto) rompe el arranque de A y C. Tampoco se dice que D se publique **inactivo** por defecto (A ya es `"active": false` en el JSON).
Cambio: variables de email **opcionales**; D solo se crea/activa si están presentes; CA: sin ellas, el bootstrap actual pasa intacto (test de regresión). La activación de D en remoto es decisión posterior (§1.3).

**H-08 · REQ-012-17/-18 asumen un sondeo que el nodo probablemente no tiene.**
Evidencia: el trigger IMAP de n8n funciona por conexión persistente (IDLE) con reconexión periódica, no por «consulta por minuto» (Unknown, T1). «Reintentar con espera creciente» y «parar tras `imap_auth_failed`» no son controlables con el trigger nativo; `imap_auth_failed` no figura en la lista cerrada de REQ-012-16 (que tiene `imap_connect_failed`); y «avisar por C tras 3 fallos seguidos» no tiene mecanismo definido (C se dispara por ejecuciones fallidas; un fallo de conexión del trigger puede no crear ejecución).
Cambio: corregir lista de códigos; describir el mecanismo real tras T1 (D7 alternativo: Schedule + nodo IMAP de lectura); CA verificable del contador y del aviso.

**H-09 · `Message-ID` en el estático de n8n vs REQ-012-13/-14.**
Evidencia: el estático del workflow vive en la base de n8n (y en el backup). Contradice «el Message-ID no sale de n8n ni se registra» en espíritu y no define purga. Solo persiste en ejecuciones de producción (Unknown).
Cambio: guardar un hash (SHA-256) del Message-ID, acotado (1 000) y documentar que está en la base de n8n y en backups; reconciliar con H-01 (clave por adjunto).

### Menores
- **H-10 · Códigos de error y alertas.** `attachment_not_pdf`/`sender_not_allowed` son descartes silenciosos: sin contador visible nadie sabe que se pierde una factura legítima (p. ej. proveedor que cambia dominio). Definir dónde se consultan (ntfy opcional ya existe, ADR-0008:#8) o aceptar y documentar.
- **H-11 · Tope de tamaño.** `FLOWPILOT_MAX_ATTACHMENT_MB` y `WEBHOOK_MAX_FILE_MB` son enteros en MiB (`env.ts:63`); fijar que se compara contra bytes **decodificados** del adjunto y no contra el tamaño base64 del correo; por defecto 4 coincide con `env.ts:68`.
- **H-12 · UI/auditoría.** Sin migración la lista de documentos mostrará origen «Webhook» (`documentos/page.tsx:93`) para correo electrónico: confuso para el revisor, no peligroso. Auditoría (`audit_sources`, `document_intake.sql:235-256`) y ADR-0007 no se ven afectados por reutilizar `kind='webhook'`; **sí** se pierde la distinción en informes futuros (S017). Registrar en D6 como coste conocido.
- **H-13 · «No hace falta migración»: confirmado** para la recomendación D6-a (usa `ingest_document`, `sources`, `webhook_gate` existentes sin cambios; `kind` CHECK permanece). La diferencia señalada entre ADR-0012 §2 y `AGENTS.md` regla 5 es real (verificado: ADR-0012:11 vs AGENTS:10) y bien planteada; ampliar un CHECK implica `drop constraint`/`add constraint`, no «solo añadir objetos».
- **H-14 · Revisión del tamaño de correo/memoria.** «Correo >20 MB: Unknown»: añadir tope de ciclos y de memoria de n8n a T1 (límite de adjuntos agregados por ciclo).
- **H-15 · EARS.** REQ-012-06, -09, -12, -13, -15 usan «THE … SHALL» sin disparador: válidos como ubicuos. REQ-012-09 y -15 son requisitos documentales no verificables por test; marcar como tales. REQ-012-12 (CA «no existe nodo…») es un negativo parcial; complementar con «ningún nodo `executeCommand`/`code` abre el binario».
- **H-16 · Plan.** 10 tareas, el máximo permitido; T1 mezcla cuatro spikes (firma, marcado IMAP, ajustes de ejecución, GreenMail) y debe ser el primero y bloquear D1; T8 y T9 deberían ir antes de «T10 cierre», correcto. Considerar dividir T1 en spike-n8n y spike-compose si el plan supera 10.
- **H-17 · Comentario `pdf-text.ts:46`** vs `MEMORY.md:78` (señalada por la spec): confirmada la contradicción documental.
- **H-18 · Alcance de «un buzón operativo».** El resto del texto habla de plantilla para un segundo buzón sin CA; acotar a «sin CA» o quitar.

## 6. Resumen de estado
| Aspecto | Estado |
|---|---|
| Citas del repo | Verified (2 imprecisiones menores) |
| Mailpit/MailHog sin IMAP; GreenMail con IMAP e imagen 2.1.18 | Verified (README/Docker Hub) |
| Variables de usuarios de GreenMail, licencia, RAM | Unknown |
| n8n 2.46.2: HMAC sin secreto en JSON, `$env`, crypto en Code, marcado IMAP, IDLE, retención | **Unknown** (docs.n8n.io inalcanzable; razonado de memoria) |
| Sin migración con D6-a | Verified |
| Choque §2.3/HMAC | Verified como ambigüedad; viabilidad técnica de (a) Unknown |

## 7. Pasos recomendados antes de aprobar
1. Corregir H-01, H-02 y la redacción de D1/H-03 en la spec (redactor, no yo).
2. Ejecutar el spike T1 **antes** de la decisión D1 y llevar sus resultados a Vidal junto con (a)/(d)/(b).
3. Re-QA breve tras los cambios.

---
© 2026 VIDAL ECOSYSTEM.
