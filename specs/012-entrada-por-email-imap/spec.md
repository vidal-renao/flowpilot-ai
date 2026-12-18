# Spec 012 · Entrada de facturas por email (IMAP en n8n)

- **Estado:** Borrador revisado tras QA, pendiente de aprobación de Vidal. Sin implementar.
- **Agente:** `architect`. **Fecha:** 2026-12-18 (revisión tras `qa-especificacion.md`, veredicto «apto con cambios»).
- **Viene de:** hoja de ruta Fase A (S012). ADR-0001, ADR-0006, ADR-0007, ADR-0008, ADR-0012, ADR-0013, ADR-0014; specs 002, 006 y 008; constitución §2.3, §4.2 a §4.4 y §5.1 a §5.4.
- **Restricciones vigentes:** cero coste, sin VPS, sin desplegar; el buzón real queda **Pending** (lo aporta Vidal); nada se envía a terceros.
- **Orden obligatorio:** el estudio T1 (qué puede hacer n8n 2.46.2) va **antes** de que Vidal decida D1. Sin T1 no hay decisión informada.

## Objetivo
Una factura PDF que llega a un buzón de correo dedicado entra sola en la bandeja de revisión del espacio correcto, por el mismo camino que cualquier cliente con webhook: `POST /api/webhooks/[sourceId]` firmado con HMAC (ADR-0007). n8n lee el buzón por IMAP y entrega cada PDF adjunto; la app sigue siendo quien guarda, valida y encola. Todo se prueba contra un buzón de test local (GreenMail en Docker), sin tocar ningún buzón real ni ningún servicio de terceros.

## Alcance
| Entra | No entra |
|---|---|
| Workflow D (`n8n/workflows/email-d.json`), publicado **inactivo** por defecto: IMAP → filtrar → firmar → webhook existente | Buzón real de Vidal (Pending: ver «Qué se necesita del buzón real») |
| Buzón de test local: GreenMail en `compose.dev.yml`, perfil `mail-test`, solo dev | Enviar, responder o reenviar correo (constitución §4.3): D **nunca** envía |
| Estado por adjunto, tope de ciclos y cuarentena (REQ-012-07, -08, -24) | Leer el cuerpo para extraer datos; OCR; imágenes y ZIP |
| Allowlist de remitentes, modo estricto `dmarc=pass` y parseo seguro de `From` | Alta de buzones desde la interfaz (credenciales IMAP solo en n8n) |
| Prueba de estructura del JSON y e2e contra el buzón local con un doble de la app | OAuth (D8) y generalización a N buzones |
| Runbook de alta de buzón, ADR de la decisión D1, ampliación del modelo de amenazas | Cambios en `/api/*`, migraciones y UI (salvo que Vidal elija otra opción en D1 o D6) |
| Adaptar `tests/unit/n8n-workflows.test.ts` y `n8n:bootstrap` sin romper A, C ni el remoto | Despliegue o activación de D en remoto (constitución §1.3; Spec 008) |

## Hechos verificados que condicionan el diseño
Leídos en el repo el 2026-12-18 (citas comprobadas por el QA independiente); ninguno ejecutado.

| # | Hecho | Fuente |
|---|---|---|
| H1 | El webhook acepta cuerpo = PDF crudo, firma `v1=<hex>` sobre `"<timestamp>.<cuerpo>"`, ventana de 300 s, nombre opcional en `x-flowpilot-filename` | `lib/webhook/verify.ts:15-17,25-49`, `app/api/webhooks/[sourceId]/route.ts:40-48` |
| H2 | Una firma repetida dentro de la ventana devuelve **401** (no 202); el límite por fuente es 60/min y devuelve 429 con `retry-after: 60`. La app no distingue «replay» de otro 401 | `supabase/migrations/20261105225600_document_intake.sql:137-151`, `route.ts:56-57` |
| H3 | La app **no rechaza** un PDF con el mismo SHA-256 en la ingesta: lo guarda y la regla `duplicate` lo marca `fail` en la revisión. Índice `(workspace_id, sha256)` no único | `lib/intake.ts:26-51`, `document_intake.sql:54`, `supabase/migrations/20261109114316_validation.sql:69` |
| H4 | `WEBHOOK_MAX_FILE_MB` es un entero en MiB (10 por defecto); en Vercel el esquema exige ≤ 4 por el límite de 4,5 MB. Respuestas: 413 `too_large`, 415 `not_pdf`/`empty` | `lib/env.ts:63,68`, `route.ts:17-19,30,66` |
| H5 | `sources.kind` solo admite `'webhook'` (CHECK); el alta de fuente es del propietario y el secreto se muestra una vez | `document_intake.sql:23`, `app/(app)/panel/[id]/intake-actions.ts:49-60` |
| H6 | n8n se autentica en la API con `FLOWPILOT_SERVICE_TOKEN`; no tiene claves de IA ni de base (ADR-0008:21); ningún workflow lleva secretos | `lib/server/service-auth.ts:29` (autenticación por token), ADR-0008:12 y :21, `tests/unit/n8n-workflows.test.ts:29` |
| H7 | El test de estructura se aplica a **todos** los JSON de `n8n/workflows/`: todo nodo HTTP usa `fpCredApi0000001`, sin `retryOnFail`, con `timeout` 300000; y prohíbe `Bearer` y cadenas hex ≥ 32 | `tests/unit/n8n-workflows.test.ts:29,38-43` |
| H8 | `buildCredentials` valida con un esquema de dos tokens obligatorios y falla si faltan; `WORKFLOW_IDS` fija los workflows a publicar; el bootstrap también corre en remoto (`FLOWPILOT_COMPOSE_FILE`) | `scripts/n8n-bootstrap.mts:15-45` |
| H9 | `/api/engine-errors` acepta cualquier `workflowId` por regex y un nombre de nodo `[\p{L}\p{N} _.-]{1,80}`; `/failed` solo admite 3 códigos y exige ejecución | `lib/server/orchestration.ts:8,16-21`, `app/api/engine-errors/route.ts` |
| H10 | Un PDF protegido o corrupto hace lanzar a `pdfjs`; la excepción se propaga y la ejecución pasa por 4 intentos hasta `fallido` | `lib/ai/providers/pdf-text.ts:46-56`, `MEMORY.md:78` |
| H11 | n8n va en `127.0.0.1:5678` en dev; el remoto no publica más puertos; el job `compose` de CI valida ambos sin perfiles | `docker/compose.dev.yml:28-29`, `docker/compose.remote.yml:38`, `.github/workflows/ci.yml:78-102` |
| H12 | **GreenMail** admite SMTP, IMAP y POP3; imagen `greenmail/standalone`, etiqueta `2.1.18` (2026-12-13) existente. **Mailpit** solo anuncia POP3, no IMAP. **MailHog** solo SMTP y API HTTP, sin IMAP | Verified por el QA independiente (README de GitHub y Docker Hub, 2026-12-18), no por mí |
| H13 | `docker/backup-n8n.sh` copia la base de n8n y conserva 7 días: todo dato personal que n8n guarde se replica ahí | `MEMORY.md:6`, `docs/runbooks/automatizacion-remota.md` |

**Unknown hasta T1** (docs.n8n.io no fue alcanzable para el QA ni para mí; nada se asume): comportamiento del nodo IMAP de n8n 2.46.2 (IDLE o sondeo, cuándo marca leído, si emite el cuerpo), acceso a `$env`/`$vars`, uso de `crypto` en nodos de código, nodo Crypto con binarios, ajustes de retención por workflow, modo de datos binarios, variables exactas de usuarios de GreenMail, licencia y RAM de GreenMail.

## Requisitos

### Entrada y filtrado
**REQ-012-01.** WHEN llega un correo al buzón configurado, THE workflow D SHALL usar solo los adjuntos y las cabeceras necesarias (`From`, `Message-ID`, `Authentication-Results`); el cuerpo no se usa, no se reenvía y no se registra.
- CA: ningún nodo de D referencia `text`, `html` ni el cuerpo; test de estructura.
- Limitación reconocida (QA H-04): el nodo IMAP probablemente descarga y parsea el mensaje entero, de modo que el cuerpo **puede pasar por memoria** de n8n. T1 comprueba si el nodo permite pedir solo cabeceras y adjuntos o descartar el cuerpo de inmediato; el resultado se documenta como limitación nDSG en el runbook, sin afirmar «nunca lo lee».

**REQ-012-02.** THE workflow D SHALL entregar al webhook únicamente adjuntos de tipo `application/pdf` (o `.pdf` con tipo genérico) cuyo contenido empiece por `%PDF-`; los demás se ignoran y se cuentan.
- CA: un correo con `.docx`, `.png` y `.zip` no genera ninguna llamada al webhook.
- CA: un `.pdf` cuyo contenido no es PDF no se entrega.
- Límite: PDF dentro de ZIP e imágenes escaneadas, fuera de alcance, ignorados sin error.

**REQ-012-03.** WHEN un correo trae varios PDF, THE workflow D SHALL enviar cada uno en su propia petición, en serie, con su propia marca de tiempo y firma, con una espera mínima de 1,1 s entre envíos, hasta 10 adjuntos por ciclo; los demás se procesan en ciclos siguientes (REQ-012-07).
- CA: 3 PDF **distintos** → 3 peticiones con 3 firmas distintas y 202 en cada una.
- CA: la espera mínima evita que dos envíos del mismo segundo con cuerpo idéntico produzcan la misma firma (H-02, ver REQ-012-05).
- Motivo del tope: 60/min por fuente (H2).

**REQ-012-04.** IF un PDF supera el tope de tamaño, THEN THE workflow D SHALL no enviarlo, SHALL registrar `attachment_too_large` y SHALL ponerlo en **cuarentena** (REQ-012-24), sin reintentarlo.
- CA: un PDF de 4,5 MB no produce petición alguna ni se reintenta en ciclos posteriores.
- El tope (`FLOWPILOT_MAX_ATTACHMENT_MB`, por defecto 4, entero) se compara con los **bytes decodificados** del adjunto, no con el tamaño base64 del correo (QA H-11), y debe coincidir con `WEBHOOK_MAX_FILE_MB` efectivo.

### Firma y autoridad
**REQ-012-05.** THE firmado SHALL seguir ADR-0007 (cabeceras `x-flowpilot-timestamp`, `x-flowpilot-signature: v1=<hmac>`, `x-flowpilot-filename`) con la marca de tiempo tomada justo antes de enviar.
- CA: el doble de la app del e2e valida con `verifySignature` real de `lib/webhook/verify.ts`, no con una reimplementación.
- CA: un reintento recalcula marca y firma; reenviar la misma firma daría 401 por `replay` (H2).
- **H-02:** como la app responde 401 igual para `replay` y para firma mala, D **no puede** saber si un 401 fue replay. Por eso D (a) deduplica por SHA-256 dentro de un correo y de un ciclo, y (b) espera ≥ 1,1 s entre envíos. CA e2e: el mismo PDF dos veces en el mismo correo y dos correos con el mismo PDF en ráfaga producen un solo envío por SHA-256, sin 401.
- Quién calcula la firma depende de D1.

**REQ-012-06.** THE secreto de firma SHALL llegar a quien firme **sin figurar en el JSON del workflow ni en el repo**, y **sin aparecer en la salida de ningún nodo ni en las ejecuciones guardadas de n8n**, por el mecanismo que T1 demuestre y Vidal apruebe en D1.
- CA: test de estructura: el JSON no contiene secreto ni valor con su forma.
- CA e2e: tras provocar un fallo, una búsqueda del secreto en la tabla de ejecuciones de n8n no lo encuentra.
- Aviso (QA H-03): una *credencial* de n8n probablemente **no puede alimentar un HMAC** (Crypto, Code y HTTP no leen su valor). Las vías reales son `$env`, `$vars` o un valor literal (prohibido). Desbloquear `$env` expondría a cualquier expresión de cualquier workflow el resto del entorno del contenedor, incluidas `N8N_ENCRYPTION_KEY` y la contraseña de la base de n8n (`docker/compose.dev.yml`), lo que **anula** la premisa de «alcance de un solo espacio». Si T1 exige abrir `$env` global, la opción (a) de D1 no es aceptable.

### Idempotencia, estados y cuarentena
**REQ-012-07.** THE workflow D SHALL llevar el estado **por adjunto**, con clave `sha256(Message-ID) + índice de adjunto`, y SHALL entregar cada adjunto de forma idempotente, uno a uno.
- Estados: `pendiente` · `entregado` (202) · `descartado` (ignorado por REQ-012-02/-10/-11) · `rechazado` (413/415 definitivo) · `cuarentena`.
- WHEN todos los adjuntos del correo están en un estado terminal (`entregado`, `descartado`, `rechazado`, `cuarentena`), THE workflow D SHALL marcar el correo como leído.
- CA: con la app respondiendo 500, 429 o sin respuesta, los adjuntos siguen `pendiente` y el correo sin marcar, y solo los pendientes se reintentan (nunca uno ya `entregado`).
- CA: con n8n parado, el correo sigue en el buzón; al arrancar se procesa. Constitución §4.4: la app no depende de n8n para guardar; lo ya guardado se conserva, y lo que se retrasa es la llegada.
- CA: los adjuntos excedentes del tope por ciclo (REQ-012-03) quedan `pendiente` y se entregan en ciclos siguientes; nunca se marcan ni se pierden.
- **Unknown (T1):** si el nodo IMAP marca como leído al leer, antes de entregar. Si solo marca al leer, se usa «no marcar» y el estado por adjunto es el que gobierna, con riesgo R2.

**REQ-012-08.** WHERE un correo se reentrega (reinicio del trigger, correo marcado de nuevo, reintento), THE sistema SHALL no entregar dos veces el mismo adjunto salvo fallo de escritura del estado.
- CA: reentregar el mismo correo 3 veces produce un solo documento por adjunto (el estado `entregado` lo corta).
- CA (ventana de fallo): si D cae entre el 202 y la escritura del estado, la reentrega produce un documento duplicado marcado `duplicate` en revisión (H3); es el único caso admitido. **Se elimina** la afirmación anterior «como máximo un duplicado»: sin estado por adjunto no había tope (QA H-01).
- El estado guarda **hash** del `Message-ID` (SHA-256), acotado a 1 000 entradas; el `Message-ID` en claro no se guarda ni se registra (QA H-09).
- Reconocimiento (R8): ese estado vive en la base de n8n y en las copias de `backup-n8n.sh` (hasta 7 días, H13); contiene hashes y estados, nunca contenido.

**REQ-012-09.** *(Requisito documental, no verificable por test.)* THE buzón SHALL ser **dedicado** a FlowPilot, no el correo personal de nadie.
- CA: el runbook lo exige. Motivo: si «leído» es parte del estado, una persona que abra el correo lo saca de la cola (R4).

### Remitentes y señales de autenticidad
**REQ-012-10.** THE workflow D SHALL descartar los correos cuyo remitente no esté en la lista de remitentes permitidos del buzón, registrando solo `sender_not_allowed`.
- CA: sin lista configurada, D **no entrega nada** (cerrado por defecto).
- CA: la lista admite direcciones exactas y dominios; la comparación ignora mayúsculas; `@proveedor.ch` acepta `a@proveedor.ch` y, solo si la regla lo dice, subdominios; **nunca** `evilproveedor.ch` (se compara el dominio completo o con punto delante).
- CA de parseo de `From` (módulo puro con tests): se evalúa la **dirección** (`addr-spec`), no el nombre visible (`"a@proveedor.ch" <x@evil.com>` se rechaza); con varias direcciones en `From`, se exigen **todas** permitidas; direcciones mal formadas se rechazan.
- La lista contiene direcciones de correo (datos personales): **no va en el JSON versionado ni en el repo**; el mecanismo de configuración lo fija T1 (D6).
- Advertencia en spec y runbook: `From` es falsificable; la lista filtra ruido, no autentica.

**REQ-012-11.** THE workflow D SHALL ofrecer, por buzón, un modo **estricto** que exige `Authentication-Results` con `dmarc=pass` emitido por el `authserv-id` esperado del proveedor, y un modo **normal**.
- Modo estricto: cabecera ausente, de otro `authserv-id` (incluida la inyectada por el remitente), o con `dmarc` ≠ `pass` (`fail`, `softfail`, `none`, `temperror`, `permerror`) → no entregar, `auth_check_failed`.
- Modo normal: solo `spf=fail`, `dkim=fail` o `dmarc=fail` del `authserv-id` esperado bloquean; ausente = desconocido y rige solo REQ-012-10.
- CA: casos de prueba para cada resultado, cabecera ausente, cabecera de otro servidor y cabecera inyectada. GreenMail no añade la cabecera: el e2e la fija a mano.
- El modo por defecto se decide cuando exista el buzón real (Pending): hasta entonces, **estricto** si el proveedor añade la cabecera y la verificación lo confirma, **normal** si no. El runbook reconoce que en modo normal el flujo es de confianza media y que la defensa final es la revisión humana (constitución §4.2).

**REQ-012-12.** THE contenido de los PDF SHALL tratarse como no fiable: D no lo abre ni lo interpreta; la app solo lo lee con `pdfjs` (texto, sin fuentes del sistema; `pdf-text.ts:50-56`).
- CA: ningún nodo de D es `executeCommand` o de código que abra, convierta o previsualice el binario del PDF, salvo el que calcula el SHA-256 y la firma, y ese solo recibe los bytes para esos cálculos.
- Fuera de alcance: antivirus. Un PDF malicioso contra `pdfjs` es riesgo residual (R6). La defensa es humana (`iban_changed`, `duplicate`, revisión).

### Privacidad (nDSG)
**REQ-012-13.** THE datos que D envía a la app SHALL ser solo el PDF y su nombre de archivo; asunto, remitente, cuerpo y `Message-ID` no salen de n8n.
- CA: el cuerpo de la petición del e2e es byte a byte el adjunto; las únicas cabeceras `x-flowpilot-*` son las tres de REQ-012-05.
- Nota: el nombre del adjunto queda en `documents.original_name` sin plazo (ADR-0013) y puede contener datos personales; es lo que ya ocurre con subida manual y webhook (`lib/intake.ts:48`) (D3).

**REQ-012-14.** THE logs de D y las ejecuciones guardadas de n8n SHALL contener solo ids, contadores y códigos de la lista fija; nunca remitente, asunto, nombre de adjunto, `Message-ID` en claro ni contenido (constitución §5.4).
- La retención se fija **por workflow**, en los ajustes del JSON de D, y no con variables globales de n8n que cambiarían el diagnóstico de A y C (ADR-0008, «Consecuencias (−)»): `saveDataSuccessExecution: "none"`, `saveDataErrorExecution: "none"`, `saveManualExecutions: false`, `saveExecutionProgress: false`.
- Si Vidal prefiere conservar ejecuciones fallidas de D para depurar: máximo **72 h**, con poda explícita, y sabiendo que el backup las conserva hasta 7 días (H13).
- CA: test de estructura sobre esos cuatro ajustes en el JSON de D; test de estructura de que A y C no cambian.
- Cuerpo y adjuntos en memoria: T1 mide el modo de datos binarios (`N8N_DEFAULT_BINARY_DATA_MODE`) y si algún binario queda en disco; se documenta (Unknown).

**REQ-012-15.** *(Requisito documental, no verificable por test.)* THE retención del correo original SHALL decidirla el dueño del buzón; el runbook recomienda mover o borrar el correo procesado a los 30 días.
- FlowPilot guarda el PDF 90 días (ADR-0005); el correo original puede vivir más en el buzón, fuera de nuestra purga.
- Consentimiento: el espacio que conecta un buzón es responsable de informar a quienes escriben a esa dirección (aviso en el runbook). Con el proveedor `local` no hay salida de datos fuera de Suiza (ADR-0012), así que no se pide consentimiento de IA (constitución §5.2 no aplica mientras no cambie el proveedor).

### Errores y resiliencia
**REQ-012-16.** THE errores propios de D SHALL clasificarse con una **lista cerrada** de códigos: `imap_connect_failed`, `imap_auth_failed`, `sender_not_allowed`, `auth_check_failed`, `attachment_not_pdf`, `attachment_too_large`, `webhook_unauthorized` (401), `webhook_rate_limited` (429), `webhook_rejected` (413/415), `webhook_unavailable` (5xx o sin respuesta) y `quarantined`.
- CA: el JSON solo emite códigos de esa lista (test de estructura). `attachment_limit` deja de ser un código: los excedentes se aplazan, no fallan (REQ-012-03).
- Estos errores ocurren **antes** de que exista una ejecución, así que no pueden usar `/api/executions/{id}/failed` (H9). Se avisa por el workflow C vía `/api/engine-errors` con el código como nombre de nodo (el regex lo admite). No se añaden códigos ni rutas a la API (D5). Mecanismo exacto (p. ej. terminar la ejecución de D con error deliberado en un nodo cuyo nombre es el código para disparar C): Proposed, a confirmar en T1.
- Descartes silenciosos (`sender_not_allowed`, `attachment_not_pdf`): no avisan; se **cuentan** en el estado y el runbook dice cómo consultarlos y que una factura legítima de un proveedor que cambia de dominio se perdería de vista (QA H-10). Aviso opcional por ntfy queda fuera de alcance.

**REQ-012-17.** IF el servidor IMAP no responde o rechaza las credenciales, THEN THE workflow D SHALL no saturar ni bloquear la cuenta, y SHALL avisar por C tras 3 fallos seguidos.
- CA: con GreenMail parado, como máximo una conexión por minuto; al volver, se procesan los correos pendientes.
- CA: tras `imap_auth_failed`, D deja de reintentar hasta que se corrija la credencial (R7).
- **Unknown (T1):** el nodo IMAP trabaja probablemente con conexión persistente (IDLE) y reconexión, sin control de espera ni contador, y un fallo de conexión del trigger puede no crear ejecución (y entonces C no se dispara). El mecanismo real (D7: trigger nativo o programación + lectura) se fija tras T1 y los CA se concretan con él. Hasta entonces este requisito es provisional.

**REQ-012-18.** THE lectura SHALL consultar el buzón como máximo una vez por minuto y la entrega SHALL respetar el límite de 60/min por fuente.
- CA: ráfaga de 5 correos con 3 PDF distintos: 15 peticiones repartidas sin 429, o con 429 gestionado (adjuntos siguen `pendiente`, ciclo siguiente).
- Tope de memoria: T1 fija el máximo de bytes de adjuntos por ciclo para no agotar la memoria de n8n (QA H-14); lo que no quepa queda `pendiente`.

### Multi-espacio y configuración
**REQ-012-19.** THE relación SHALL ser una fuente = un buzón = un espacio de trabajo; la configuración de D (host, puerto, TLS, carpeta, `sourceId`, remitentes, tope de MB, modo de autenticidad) SHALL llegar por el mecanismo que fije T1, sin ir en el JSON versionado.
- CA: dos buzones exigen dos instancias de D con configuración propia, nunca un workflow que decida el espacio por el contenido del correo.
- CA: un secreto de una fuente solo autoriza ingestas en el espacio de esa fuente (`route.ts:22-27,59-64`); el aislamiento sigue siendo el de RLS y el `workspace_id` de la fuente.
- Se entrega **un** buzón operativo (el de test). La plantilla para un segundo buzón queda fuera, sin criterios de aceptación (QA H-18).

### Entorno y pruebas
**REQ-012-20.** THE `docker/compose.dev.yml` SHALL incluir un servicio `mail-test` (GreenMail) bajo el perfil `mail-test`, con imagen fijada a `greenmail/standalone:2.1.18` (digest a comprobar en T2), puertos solo en `127.0.0.1` para el script del host; n8n lo alcanza por nombre de servicio dentro de la red de compose. `compose.remote.yml` SHALL no contenerlo.
- CA: el job `compose` de CI valida dev **también con `--profile mail-test`** (sin ese perfil `docker compose config` no valida el servicio) y valida remoto igual que hoy (H11).
- CA: con el perfil apagado, `docker compose up` de desarrollo no cambia.

**REQ-012-21.** THE `n8n:bootstrap` SHALL tratar las variables de email como **opcionales** y SHALL crear las credenciales de D y publicar D solo si están presentes; D se importa **inactivo** (`"active": false`) y se activa por decisión posterior.
- CA (regresión): sin variables de email, el bootstrap actual pasa intacto, en dev y en remoto, con A y C como hoy.
- CA: con variables presentes pero cortas o ausentes a medias, falla sin imprimir valores.
- CA: `WORKFLOW_IDS` mantiene A y C como mínimo; D se añade de forma condicional.
- La activación de D en remoto es decisión posterior (constitución §1.3).

**REQ-012-22.** THE test de estructura SHALL cubrir D con las reglas propias, sin debilitar las de A y C.
- CA: `tests/unit/n8n-workflows.test.ts` distingue los workflows que llaman a la API con token de servicio (A, C) del que llama al webhook firmado (D). En D: sin `Bearer`, sin `retryOnFail`, `timeout` 300000, URL con la forma `/api/webhooks/<uuid o variable>`.
- CA: el JSON de D no contiene secretos, `Bearer`, hex ≥ 32, cuerpo, asunto ni remitentes en claro; usa credenciales solo por `id` y `name`; los cuatro ajustes de retención de REQ-012-14; solo códigos de REQ-012-16.
- CA: A y C pasan intactos.

**REQ-012-23.** THE prueba e2e SHALL ejecutarse sin red externa: GreenMail + n8n + un servidor HTTP local que implementa el contrato del webhook con `verifySignature` y registra solo longitud, SHA-256 y cabeceras.
- Casos mínimos: 1 PDF válido → 202; 3 PDF distintos; mismo PDF dos veces en el mismo correo; dos correos con el mismo PDF en ráfaga; sin PDF; adjunto no PDF; remitente no permitido; `From` con nombre visible falso; `Authentication-Results` fail/ausente/inyectada; PDF de 5 MB (cuarentena sin reintento); correo con PDF grande + PDF válido (el válido se entrega una vez y el grande no se reintenta); firma rechazada; servidor devolviendo 500 y 429; servidor caído y vuelto a levantar; GreenMail caído y vuelto a levantar; búsqueda del secreto en las ejecuciones de n8n tras un fallo.
- Se lanza con `npm run test:email-e2e`, fuera del CI por defecto (necesita Docker y n8n). Incorporarlo a CI queda como decisión posterior. Nunca habla con Supabase, Vercel ni un buzón real.

**REQ-012-24.** THE workflow D SHALL poner en **cuarentena** un adjunto o correo cuando agote **5 ciclos** de reintento (fallos 5xx, 429, red) o cuando incumpla un límite no recuperable (`attachment_too_large`).
- Cuarentena = el adjunto pasa a estado `cuarentena`, el correo se marca leído (cuando todos sus adjuntos son terminales), se registra `quarantined` con el código de causa y se avisa por C. El correo **sigue en el buzón**; una persona lo gestiona (p. ej. reenviar el PDF a mano o subirlo en `/panel/[id]`). Nada se reentrega automáticamente desde cuarentena.
- CA: un PDF grande + un PDF válido no generan bucle: el válido se entrega una vez, el grande va a cuarentena en el primer ciclo, el correo se marca leído y no se vuelve a tocar.
- CA: un 5xx persistente en un adjunto produce, como máximo, 5 intentos de entrega de ese adjunto antes de la cuarentena, sin superar el 60/min por fuente.

## Qué se necesita del buzón real (Pending, lo aporta Vidal)
Nada de esto se pide ni se guarda en el repo. Los valores van solo a `docker/.env` (permisos `600`) o al mecanismo de configuración que fije T1, y se importan a n8n con `n8n:bootstrap`.

| Dato | Para qué |
|---|---|
| Proveedor y dirección dedicada (p. ej. `facturas@…`) | REQ-012-09 |
| Host y puerto IMAP | Conexión |
| Cifrado: TLS implícito (993) o STARTTLS (143); nunca sin cifrar fuera de test | Transporte |
| Usuario y **contraseña de aplicación** (o OAuth, D8) | Autenticación; no la contraseña principal |
| IMAP habilitado en la cuenta; en Microsoft 365, si el administrador lo permite | Sin esto no hay lectura |
| Carpeta a leer y, si procede, carpeta de procesados | Estados del correo |
| Qué hacer con el correo procesado: dejar, mover o borrar, y a los cuántos días | REQ-012-15 |
| Lista de remitentes permitidos del espacio | REQ-012-10 |
| Espacio y fuente (`sourceId`) destino, creada con el alta normal | REQ-012-19 |
| `authserv-id` y si el proveedor añade `Authentication-Results` con `dmarc` (se comprueba con un correo real) | REQ-012-11 |

Con Microsoft 365 la autenticación básica IMAP está deshabilitada en muchos tenants (Unknown sin consultar a su administrador); Gmail exige contraseña de aplicación con verificación en dos pasos.

## Buzón de test local
**GreenMail** (`greenmail/standalone:2.1.18`): SMTP + IMAP + POP3 en un contenedor, solo dev, sin coste (H12, Verified por el QA independiente). **Mailpit** solo ofrece POP3 y **MailHog** no ofrece IMAP: descartados como buzón de lectura. **Unknown hasta T2:** variables exactas para crear usuarios y enlazar a `0.0.0.0` dentro del contenedor (de memoria `GREENMAIL_OPTS=-Dgreenmail.setup.test.all -Dgreenmail.hostname=0.0.0.0 -Dgreenmail.users=…`), licencia (Apache-2.0 de memoria, no comprobada) y consumo de RAM de la JVM. Credenciales de test sintéticas, nunca reutilizadas.

## Impacto en la base de datos
Ninguno con la recomendación D6 (confirmado por el QA, H-13): D usa `ingest_document`, `sources` y `webhook_gate` sin cambios; el CHECK de `kind` permanece.

Si Vidal elige D6-b o D1-b, haría falta, y solo entonces:
- Ampliar `sources.kind` de `check (kind in ('webhook'))` a `('webhook','email')` (`document_intake.sql:23`): recrear la restricción no es «solo añadir objetos».
- Columna opcional de remitentes permitidos, schema `flowpilot`, RLS ya forzada en `sources`, con tests RLS nuevos (aislamiento entre espacios y rol propietario).
Nada se aplica en remoto sin petición explícita.

## UI mínima
Fuera de alcance con D6-a. Coste conocido (QA H-12): la lista de documentos mostrará origen «Webhook» para los de correo (`documentos/page.tsx:93`), y se pierde esa distinción en informes futuros (S017); no es peligroso. Si Vidal elige D6-b, se añade selector de tipo e indicador «última recepción» (`sources.last_used_at` ya existe) en DE/EN/ES con `next-intl`, accesible por teclado, con test de catálogos; lo haría `ui`.

## Casos límite
| Caso | Comportamiento |
|---|---|
| Correo sin adjuntos | Terminal al leerlo; se marca leído; nada se entrega |
| Mismo PDF dos veces en un correo, o en ráfaga | Un solo envío por SHA-256 (REQ-012-05); el resto `descartado` |
| PDF protegido o corrupto | Se entrega; la app lo reintenta 4 veces y termina `fallido` (H10). Visible en Ejecuciones |
| PDF escaneado sin texto | Se entrega; revisión con `no_text_layer` (spec 006) |
| PDF > tope + PDF válido en el mismo correo | El válido se entrega; el grande a cuarentena; correo marcado; sin bucle |
| Más de 10 PDF en un correo | 10 por ciclo; el resto `pendiente` y se entregan en ciclos siguientes |
| Nombre de adjunto con rutas o caracteres de control | `safeFileName` de la app lo normaliza |
| Correo >20 MB en total | Unknown el límite de memoria de n8n; T1 fija un tope de bytes por ciclo |
| Reloj de n8n desfasado más de 300 s | 401; `webhook_unauthorized` y aviso |
| Secreto rotado en el panel | 401 hasta actualizar el secreto donde lo guarde quien firme; el runbook lo cubre |
| Fuente desactivada | 401; el adjunto sigue `pendiente` hasta 5 ciclos y entra en cuarentena |
| Dos instancias de n8n sobre el mismo buzón | Prohibido por runbook (R5) |
| Proveedor legítimo que cambia de IBAN | La app marca `iban_changed`; D no lo evalúa |
| Proveedor que cambia de dominio | `sender_not_allowed` silencioso; se cuenta (REQ-012-16) |

## Seguridad y autorización
- Credenciales IMAP solo en n8n (cifradas por `N8N_ENCRYPTION_KEY`) y en `docker/.env`; la app no las conoce.
- Superficie nueva: conexión saliente de n8n al IMAP; ningún puerto de entrada nuevo. Los puertos de GreenMail, solo en loopback y con el perfil activo.
- D nunca envía correo (constitución §4.3).
- Un secreto de firma comprometido permite inyectar PDF **en un solo espacio** (SECURITY A3); se rota desde el panel. Esa propiedad vale solo si el secreto no queda al alcance de más de lo necesario (REQ-012-06).
- Modelo de amenazas: se amplía `docs/SECURITY.md` (tarea de `security`) con correo falsificado, `Authentication-Results` inyectada, PDF malicioso, fuga del secreto en n8n, buzón comprometido y datos de ejecución en backups.
- Revisión independiente: quien implementa no revisa (ver `tasks.md`).

## Estrategia de validación
1. **Estructura del JSON (TDD, primero):** ampliación de `tests/unit/n8n-workflows.test.ts` (REQ-012-22) en rojo antes de crear D.
2. **Lógica de filtrado:** allowlist, parseo de `From`, `Authentication-Results`, tamaño, estado por adjunto, tope de ciclos y cuarentena viven en un módulo puro (`n8n/lib/`) con tests de caso válido, inválido y límite; la forma de embeberlo en el JSON la fija T1.
3. **Bootstrap:** tests de `buildCredentials` con variables opcionales y regresión sin ellas (REQ-012-21).
4. **e2e con buzón local:** REQ-012-23, con evidencia en `docs/qa/`.
5. **Compose:** `docker compose config` en CI, también con `--profile mail-test` (REQ-012-20).
6. **Sin tests RLS nuevos** mientras no haya migración.
7. **Buzón real:** nada hasta que Vidal lo pida; prueba manual con un correo propio.

## Decisiones de Vidal
La columna «Decisión» es **Propuesta**: no vale hasta que Vidal la apruebe. **D1 no se decide hasta tener los resultados de T1.**

| # | Pregunta | Decisión | Alternativa descartada |
|---|---|---|---|
| D1 | ¿Quién firma el HMAC si §2.3 y ADR-0001:13 dicen que n8n nunca recibe claves? (tabla de trade-offs abajo; **decisión de Vidal tras T1**) | **Propuesta condicionada al resultado de T1:** (a) si T1 demuestra que n8n firma **sin abrir `$env` global** ni dejar el secreto en JSON o ejecuciones → (a), con ADR que aclare §2.3 «acotada a secretos de fuente de un solo espacio». Si exige abrir `$env` → **(d) firmador mínimo** en contenedor aparte. (b) queda tercera opción | (b) endpoint propio con token de servicio: cumple §2.3 al pie de la letra pero cambia API y base, se salta HMAC y replay y se aparta del enunciado. (c) servicio puente en `worker/` ya **descartada**: solo mueve la clave y mete IMAP en el worker |
| D2 | ¿Qué buzón de test local? | **Propuesta: GreenMail 2.1.18**, perfil `mail-test` | Mailpit (solo POP3) y MailHog (sin IMAP): sin IMAP no sirven |
| D3 | ¿Qué sale del correo hacia la app? | **Propuesta: solo el PDF y su nombre de archivo**; asunto, remitente y `Message-ID` se quedan en n8n | Enviar remitente como metadato: exige columna nueva y amplía datos personales sin plazo (ADR-0013) |
| D4 | ¿Cómo se marca lo procesado? | **Propuesta: estado por adjunto en n8n y correo marcado leído cuando todos sean terminales**; buzón dedicado; mover o borrar lo decide el dueño | Mover siempre a «Procesadas»: más estados, y el nodo quizá no lo soporta (Unknown) |
| D5 | ¿Se garantiza unicidad en la ingesta? | **Propuesta: no.** Idempotencia en D (estado por adjunto) y red de seguridad `duplicate` en revisión; sin cambios de API ni de códigos | Índice único en `ingest_document`: correcto a largo plazo, pero exige migración y cambio de contrato |
| D6 | ¿Tipo de fuente `email` y remitentes en la base? | **Propuesta: no.** `kind='webhook'`, remitentes en la configuración de n8n, cero migraciones; coste conocido: origen «Webhook» en la lista | Migración aditiva con `kind='email'`, columna de remitentes y selector DE/EN/ES |
| D7 | ¿Cómo se lanza la lectura? | **Propuesta: la decide T1**: nodo IMAP nativo si cumple REQ-012-07 y -17; si no, programación + lectura | Fijarlo ya sin conocer el nodo |
| D8 | ¿OAuth para Microsoft 365 o Gmail? | **Propuesta: fuera de alcance**; contraseña de aplicación; si el buzón real lo exige, nueva decisión | Implementar OAuth sin buzón real que probar |
| D9 | ¿Qué hacer con las ejecuciones fallidas de D? | **Propuesta: no guardarlas** (`none`); diagnóstico por códigos y C | Guardarlas ≤ 72 h para depurar: más cómodo, más datos personales y 7 días en backups |

### Trade-offs de D1
| Criterio | (a) n8n guarda el secreto de la fuente | (b) endpoint propio + token de servicio | (d) firmador mínimo en contenedor aparte |
|---|---|---|---|
| Cumple §2.3 al pie de la letra | **No** (aclaración acotada, ADR) | Sí | Sí: n8n no recibe el secreto |
| Cumple «firmada con HMAC al webhook existente» | Sí | No | Sí |
| Cambios en app, API o base | Ninguno | Endpoint nuevo, `kind='email'`, migración, tests RLS | Ninguno |
| Alcance si n8n se compromete | Un espacio, **solo si** no hace falta abrir `$env` global; si se abre, también `N8N_ENCRYPTION_KEY` y la base de n8n | Cualquier fuente de tipo email (el token ya escribe pasos de cualquier ejecución, SECURITY A4) | n8n puede pedir firmas para ese espacio, pero no lee el secreto |
| Replay y límite por fuente | Los del webhook (H2) | Hay que reimplementarlos | Los del webhook (H2) |
| Encaje con `n8n:bootstrap` y su test | Credencial y excepción en el test (H7, H8) | Encaja con A y C | Contenedor nuevo y su imagen; el test de D no cambia |
| Incógnita técnica | Si n8n puede firmar con un secreto que no esté en el JSON ni en `$env` global (T1) | Ninguna técnica | Contenedor, secreto como archivo montado, red de compose, imagen mínima sin root |
| Esfuerzo | Medio, con riesgo en T1 | Alto | Medio-alto (un contenedor y sus pruebas) |

**Recomendación:** decidir tras T1. Con el conocimiento actual, (a) solo es aceptable si no abre `$env` global; en caso contrario (d). (b) es plan C. Cambiar la constitución exige ADR aprobado por Vidal (`docs/constitution.md:3`).

## Diferencias detectadas
Anotadas, **no resueltas**; Vidal decide.

| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Quién tiene claves | Constitución §2.3 (`docs/constitution.md:14`) enumera «claves de IA, de CRM y `service_role`» y añade «n8n nunca recibe claves»; ADR-0001:13 lo generaliza | ADR-0007:11-12: el secreto de fuente solo vive cifrado en la app; firmar desde n8n lo expone. Es una **ambigüedad** que un ADR aclara, no un choque literal | D1 |
| Migraciones aditivas | ADR-0012 §2 (`docs/adr/0012-mvp-orquestado.md:11`): Claude aplica en Zúrich, sin preguntar, las que «solo añaden objetos», e informa después | `AGENTS.md` regla 5 (línea 10): nunca aplicar migraciones en remoto sin petición explícita. Además, ampliar un CHECK no es solo añadir. **Se reconoce la contradicción y no se elige**: con D6-a no hace falta migración | D6 |
| Test de estructura de workflows | `tests/unit/n8n-workflows.test.ts:38-43`: todo nodo HTTP de cualquier workflow usa el token de servicio | D llama a un webhook con firma | REQ-012-22 |
| «Errores con código de lista fija» | ADR-0008:14-15 y `failureCodes` (`orchestration.ts:8`): 3 códigos ligados a una ejecución | Los fallos de entrada ocurren antes de que exista ejecución | REQ-012-16, D5 |
| Constitución §4.4 | La app no depende de n8n para guardar datos | Aquí n8n es la **entrada**: sin n8n no entra nada nuevo; el correo espera en el buzón | REQ-012-07 |
| Comentario de `pdf-text.ts:46` | «el proveedor lo trata como documento sin texto» | `MEMORY.md:78` y spec 006: la excepción se propaga y reintenta (confirmada por el QA, H-17) | Solo documental; lo corrige quien toque ese archivo |
| Límite de tamaño | `WEBHOOK_MAX_FILE_MB` por defecto 10 y bucket de 10 MB (`document_intake.sql:322`) | Tope efectivo en Vercel: 4 MB (`lib/env.ts:68`) | REQ-012-04 usa 4 MB |

## Cierre de hallazgos del QA
| Hallazgo | Respuesta en esta revisión |
|---|---|
| H-01 (bloqueante) | REQ-012-07, -08, -24, -03, -04; se elimina «como máximo un duplicado» |
| H-02 | REQ-012-03 y -05: dedupe por SHA-256 y espera ≥ 1,1 s; caso e2e |
| H-03 | REQ-012-06, -19 y D1 reformulada con (a), (b), (d); T1 antes de decidir |
| H-04 | REQ-012-01 reformulado con la limitación |
| H-05 | REQ-012-14: retención por workflow con cifras (72 h opcional, backup 7 días), D9 |
| H-06 | REQ-012-10 y -11: parseo de `From`, dominio completo, modo estricto `dmarc=pass` con `authserv-id` |
| H-07 | REQ-012-21: variables opcionales, D inactivo, regresión |
| H-08 | REQ-012-16 (`imap_auth_failed` añadido, lista cerrada) y -17 (provisional hasta T1) |
| H-09 | REQ-012-08: hash del `Message-ID`, acotado, reconocido en backups |
| H-10 a H-18 | Descartes silenciosos y tope de bytes por ciclo (REQ-012-16, -18); bytes decodificados (-04); coste de UI en D6; EARS: REQ-012-09 y -15 marcados documentales; REQ-012-12 complementado; «segundo buzón» sin CA; citas `route.ts:56-57` y `service-auth.ts:29` corregidas |

## Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | n8n 2.46.2 no puede firmar HMAC sin abrir `$env` global o dejar el secreto en JSON o ejecuciones | Unknown | T1 antes de D1; si falla, (d) |
| R2 | El nodo IMAP marca como leído al leer, antes de entregar | Unknown | T1; el estado por adjunto gobierna, con «no marcar» si hace falta |
| R3 | Mailpit y MailHog sin IMAP | Verified por QA independiente | GreenMail elegido |
| R4 | Una persona abre el correo y lo saca de la cola | Proposed | Buzón dedicado; el estado por adjunto no depende solo de «leído» |
| R5 | Dos lectores del mismo buzón | Proposed | Un n8n por buzón; `duplicate` compensa |
| R6 | PDF malicioso contra `pdfjs` | Unknown | Sin ejecución en D; mantener `pdfjs-dist` al día; antivirus fuera de alcance |
| R7 | Credenciales erróneas repetidas bloquean la cuenta | Proposed | REQ-012-17 |
| R8 | n8n y su backup conservan datos (estado, hashes, posibles ejecuciones) | Unknown | REQ-012-14 y -08; ajustes por workflow; documentado |
| R9 | Hobby de Vercel: 4 MB y tiempos de función | Verified el tope de 4 MB (`env.ts:68`); resto sin consultar | Cuarentena de lo grande |
| R10 | `Authentication-Results` depende del proveedor | Unknown | Modo estricto o normal por buzón (REQ-012-11) |
| R11 | Debilitar el test de estructura de A y C | Proposed | REQ-012-22 |
| R12 | Spec sin implementar ni ejecutar | Verified | Todo es diseño; nada se ha corrido |
| R13 | El cuerpo del correo pasa por memoria de n8n | Unknown | T1; documentado como limitación (REQ-012-01) |

## Plan y tareas
Ver `plan.md` y `tasks.md` (10 tareas en dos fases; la fase 2 no empieza hasta que Vidal decida D1).

---
© 2026 VIDAL ECOSYSTEM.
