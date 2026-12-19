# Spec 012 · Entrada de facturas por email (IMAP en n8n)

- **Estado:** Aprobada por Vidal el 2026-12-19 (spec y plan; tras 3 pasadas de revisión independiente). Las decisiones D se aprueban con la recomendación de la columna «Decisión», **salvo D1 y D7, que se deciden tras el informe de T3** (el spec lo difiere). Sin implementar.
- **Agente:** `architect`. **Fecha:** 2026-12-18 (1.ª revisión tras `qa-especificacion.md`; 2.ª tras `qa-cierres.md`; 3.ª tras `qa-tercera-pasada.md`, veredicto «apto con cambios». Los N-xx son de `qa-cierres.md`; los F-xx, de `qa-tercera-pasada.md`).
- **Viene de:** hoja de ruta Fase A (S012). ADR-0001, ADR-0006, ADR-0007, ADR-0008, ADR-0012, ADR-0013, ADR-0014; specs 002, 006 y 008; constitución §2.3, §4.2 a §4.4 y §5.1 a §5.4.
- **Restricciones vigentes:** cero coste, sin VPS, sin desplegar; el buzón real queda **Pending** (lo aporta Vidal); nada se envía a terceros.
- **Orden obligatorio:** los estudios T1 (buzón de test) y T2 (qué puede hacer n8n 2.46.2) van **antes** de que Vidal decida D1 y D7. Sin ellos no hay decisión informada.
- **Vocabulario:** una **pasada** es una ejecución de D que procesa los adjuntos pendientes de un buzón. Cuándo ocurre una pasada (por correo nuevo, por programación o por ambos) lo fija D7 tras T2; **los requisitos de abajo valen para cualquiera de esos mecanismos** (N-05).

## Objetivo
Una factura PDF que llega a un buzón de correo dedicado entra sola en la bandeja de revisión del espacio correcto, por el mismo camino que cualquier cliente con webhook: `POST /api/webhooks/[sourceId]` firmado con HMAC (ADR-0007). n8n lee el buzón por IMAP y entrega cada PDF adjunto; la app sigue siendo quien guarda, valida y encola. Todo se prueba contra un buzón de test local (GreenMail en Docker), sin tocar ningún buzón real ni ningún servicio de terceros.

## Alcance
| Entra | No entra |
|---|---|
| Workflow D (`n8n/workflows/email-d.json`), publicado **inactivo** por defecto: IMAP → filtrar → firmar → webhook existente | Buzón real de Vidal (Pending: ver «Qué se necesita del buzón real») |
| Buzón de test local: GreenMail en `compose.dev.yml`, perfil `mail-test`, solo dev | Enviar, responder o reenviar correo (constitución §4.3): D **nunca** envía |
| Estado por adjunto, reintentos con plazo, cuarentena, una sola pasada a la vez y rescate (REQ-012-07, -08, -24 a -26) | Leer el cuerpo para extraer datos; OCR; imágenes y ZIP |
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

**Unknown hasta T2** (docs.n8n.io no fue alcanzable para el QA ni para mí; nada se asume): comportamiento del nodo IMAP de n8n 2.46.2 (IDLE o sondeo, cuándo marca leído, si emite el cuerpo), acceso a `$env`/`$vars`, uso de `crypto` en nodos de código, nodo Crypto con binarios, ajustes de retención por workflow, modo de datos binarios, variables exactas de usuarios de GreenMail, licencia y RAM de GreenMail.

## Requisitos

### Entrada y filtrado
**REQ-012-01.** WHEN llega un correo al buzón configurado, THE workflow D SHALL usar solo los adjuntos y las cabeceras necesarias (`From`, `Message-ID`, `Authentication-Results`); el cuerpo no se usa, no se reenvía y no se registra.
- CA: ningún nodo de D referencia `text`, `html` ni el cuerpo; test de estructura.
- Limitación reconocida (QA H-04): el nodo IMAP probablemente descarga y parsea el mensaje entero, de modo que el cuerpo **puede pasar por memoria** de n8n. T2 comprueba si el nodo permite pedir solo cabeceras y adjuntos o descartar el cuerpo de inmediato; el resultado se documenta como limitación nDSG en el runbook, sin afirmar «nunca lo lee».

**REQ-012-02.** THE workflow D SHALL entregar al webhook únicamente adjuntos de tipo `application/pdf` (o `.pdf` con tipo genérico) cuyo contenido empiece por `%PDF-`; los demás se ignoran y se cuentan.
- CA: un correo con `.docx`, `.png` y `.zip` no genera ninguna llamada al webhook.
- CA: un `.pdf` cuyo contenido no es PDF no se entrega.
- Límite: PDF dentro de ZIP e imágenes escaneadas, fuera de alcance, ignorados sin error.

**REQ-012-03.** WHEN un correo trae varios PDF, THE workflow D SHALL enviar cada uno en su propia petición, en serie, con su propia marca de tiempo y firma, con una espera mínima de 1,1 s entre envíos, hasta 10 adjuntos por pasada; los demás se procesan en pasadas siguientes (REQ-012-07).
- CA: 3 PDF **distintos** → 3 peticiones con 3 firmas distintas y 202 en cada una.
- CA: la espera mínima evita que dos envíos del mismo segundo con cuerpo idéntico produzcan la misma firma (H-02, ver REQ-012-05).
- Motivo del tope: 60/min por fuente (H2).

**REQ-012-04.** IF un PDF supera el tope de tamaño, THEN THE workflow D SHALL no enviarlo, SHALL registrar `attachment_too_large` y SHALL ponerlo en **cuarentena** (REQ-012-24), sin reintentarlo.
- CA: un PDF de 4,5 MB no produce petición alguna ni se reintenta en pasadas posteriores.
- El tope (`FLOWPILOT_MAX_ATTACHMENT_MB`, por defecto 4, entero) se compara con los **bytes decodificados** del adjunto, no con el tamaño base64 del correo (QA H-11), y debe coincidir con `WEBHOOK_MAX_FILE_MB` efectivo.

### Firma y autoridad
**REQ-012-05.** THE firmado SHALL seguir ADR-0007 (cabeceras `x-flowpilot-timestamp`, `x-flowpilot-signature: v1=<hmac>`, `x-flowpilot-filename`) con la marca de tiempo tomada justo antes de enviar.
- CA: el doble de la app del e2e valida con `verifySignature` real de `lib/webhook/verify.ts`, no con una reimplementación.
- CA: un reintento recalcula marca y firma; reenviar la misma firma daría 401 por `replay` (H2).
- **H-02:** como la app responde 401 igual para `replay` y para firma mala, D **no puede** saber si un 401 fue replay. Por eso D (a) deduplica por SHA-256 **solo dentro de un correo**, y (b) espera ≥ 1,1 s entre envíos, lo que da marcas de tiempo, y por tanto firmas, distintas aunque el cuerpo sea idéntico. **Entre correos distintos no se deduplica** (F-07): el mismo PDF en dos correos se entrega dos veces y la regla `duplicate` lo marca en revisión. CA e2e: el mismo PDF dos veces en el mismo correo produce un solo envío; el mismo PDF en dos correos en ráfaga produce dos envíos, ambos 202.
- Quién calcula la firma depende de D1.

**REQ-012-06.** THE secreto de firma SHALL llegar a quien firme **sin figurar en el JSON del workflow ni en el repo**, y **sin aparecer en la salida de ningún nodo ni en las ejecuciones guardadas de n8n**, por el mecanismo que T2 demuestre y Vidal apruebe en D1.
- CA: test de estructura: el JSON no contiene secreto ni valor con su forma.
- CA e2e (N-06): como D guarda **cero** ejecuciones (REQ-012-14), buscar en ellas sería una prueba vacua. La prueba se hace con una **copia de D con retención activa** (solo en test, nunca publicada) y un fallo provocado: el secreto no aparece en la tabla de ejecuciones de n8n **ni en los logs del contenedor de n8n**. Se repite con D real y se buscan los logs del contenedor.
- Aviso (QA H-03): una *credencial* de n8n probablemente **no puede alimentar un HMAC** (Crypto, Code y HTTP no leen su valor). Las vías reales son `$env`, `$vars` o un valor literal (prohibido). Desbloquear `$env` expondría a cualquier expresión de cualquier workflow el resto del entorno del contenedor, incluidas `N8N_ENCRYPTION_KEY` y la contraseña de la base de n8n (`docker/compose.dev.yml`), lo que **anula** la premisa de «alcance de un solo espacio». Si T2 exige abrir `$env` global, la opción (a) de D1 no es aceptable.

### Idempotencia, estados y cuarentena
**REQ-012-07.** THE workflow D SHALL llevar el estado **por adjunto** y SHALL entregar cada adjunto de forma idempotente, uno a uno.
- **Clave del estado (N-01, F-04, F-08):** `identidad del correo + índice de adjunto + tamaño declarado del adjunto`. La clave **no incluye el SHA-256**: el tamaño se lee de la estructura del mensaje sin descargar el adjunto. El SHA-256 se calcula tras descargar, se guarda en la entrada y sirve solo para deduplicar dentro del correo (REQ-012-05).
- **Identidad del correo, con tres niveles y el nivel guardado en la entrada:** (1) `Message-ID`, si existe y **no figura ya en el estado con otro UID** («único» = único en el estado, no en todo el buzón); (2) `UIDVALIDITY + UID` IMAP, si falta el `Message-ID` o está repetido; (3) hash de cabeceras estables (`From`, `Date`, `Subject`, tamaño total), si tampoco hay UID. El nivel **se guarda con la entrada y no se recalcula**: expulsar otra entrada no cambia la clave de un correo `pendiente`. Si cambia `UIDVALIDITY` (buzón reiniciado), las entradas de nivel 2 dejan de valer: se avisa y los correos se reclasifican en nivel 3.
- **Sin descarga innecesaria (F-04):** cada pasada lee UID, cabeceras y estructura de los correos no leídos y descarga el binario **solo** de los adjuntos `pendiente` cuya espera ya venció. Un adjunto en espera o en pausa por 401 no se vuelve a descargar. CA e2e: con un adjunto en espera de 60 min, los bytes descargados por pasada son cero (o solo cabeceras). **Unknown (T2):** si el nodo IMAP permite leer solo estructura; plan B: no lanzar pasada hasta que venza algún adjunto, más un barrido de baja frecuencia.
- Estados: `pendiente` · `entregado` (202) · `descartado` (ignorado por REQ-012-02/-10/-11, o duplicado por SHA-256 dentro del correo) · `rechazado` (413/415 definitivo) · `cuarentena`.
- WHEN todos los adjuntos del correo están en un estado terminal (`entregado`, `descartado`, `rechazado`, `cuarentena`), THE workflow D SHALL marcar el correo como leído.
- Fallos de la app (N-02), con tres clases:
  - **Transitorios** (5xx, sin respuesta, tiempo agotado): el adjunto sigue `pendiente`, se anota `primer_fallo` y `proximo_intento` con espera creciente (1, 2, 4 … hasta 60 min) y **la pasada continúa con el siguiente adjunto** (F-03).
  - **429**: no cuenta como fallo y detiene la pasada hasta pasado el `retry-after`.
  - **401** (secreto rotado, fuente desactivada, reloj desfasado): **la pasada se corta al primer 401**; el adjunto sigue `pendiente` sin anotar fallo; tras 3 pasadas seguidas con 401, D se **pausa**, avisa **una vez** con `webhook_unauthorized` y prueba cada 15 min con **una sola petición** (el adjunto pendiente más antiguo); con el primer 202 se reanuda sola. Nunca va a cuarentena por 401.
  - **Permanentes** (413/415, `attachment_too_large`): `rechazado` o `cuarentena` sin reintento.
- CA: con la app respondiendo 500 o sin respuesta, los adjuntos siguen `pendiente`, el correo sin marcar y solo los pendientes se reintentan (nunca uno ya `entregado`); un adjunto que falla **no impide** entregar los siguientes de la misma pasada.
- CA: correo **sin** `Message-ID`: dos correos distintos sin él, con PDF distintos, se entregan ambos; el mismo correo reentregado se entrega una sola vez.
- CA: expulsar la entrada de un correo con `Message-ID` M no cambia la clave de otro correo `pendiente` con el mismo M y otro UID (F-08).
- CA: con n8n parado, el correo sigue en el buzón; al arrancar se procesa. Constitución §4.4: la app no depende de n8n para guardar; lo ya guardado se conserva, y lo que se retrasa es la llegada.
- CA: los adjuntos excedentes del tope por pasada (REQ-012-03) quedan `pendiente` y se entregan en pasadas siguientes; nunca se marcan ni se pierden.
- **Expulsión (N-03):** el estado se acota a 1 000 correos expulsando solo los más antiguos **con todos sus adjuntos terminales**; nunca se expulsa un `pendiente`. Plazo en el tiempo (F-14): además, se expulsan las entradas terminales de más de **90 días** (alineado con ADR-0005; Proposed).
- **Pasadas de barrido (N-05):** para que existan reintentos, D debe tener pasadas aunque no llegue correo nuevo (al arrancar y periódicas). Si el nodo IMAP nativo no re-emite correos pendientes, D7 **debe** ser «programación + lectura». Esto lo decide Vidal con los resultados de T2.
- **Unknown (T2):** si el nodo IMAP marca como leído al leer, antes de entregar. Si solo marca al leer, se usa «no marcar» y el estado por adjunto es el que gobierna, con riesgo R2.

**REQ-012-08.** WHERE un correo se reentrega (reinicio del trigger, correo marcado de nuevo, reintento), THE sistema SHALL no entregar dos veces el mismo adjunto, salvo en las fuentes de duplicado enumeradas aquí.
- CA: reentregar el mismo correo 3 veces produce un solo documento por adjunto (el estado `entregado` lo corta).
- **Fuentes de duplicado admitidas (N-03, F-06), todas detectadas luego por la regla `duplicate` en revisión (H3):** (1) caída de D o de n8n entre el 202 y la escritura del estado (la ventana es de un adjunto solo si el estado se persiste adjunto a adjunto, REQ-012-25); (2) pérdida o restauración del estado de n8n desde un backup anterior (hasta 7 días, H13) o borrado manual del estado; (3) ejecuciones solapadas, **excluidas** por REQ-012-25 y solo posibles si falla esa exclusión; (4) el mismo PDF llegando legítimamente en correos distintos, que no es un fallo de D; (5) **respuesta perdida tras guardar**: la app guardó el documento pero D no recibió el 202 (tiempo agotado o corte), así que reintenta; se asume por diseño (D no puede distinguirlo de un fallo real, H2). **Se elimina** la afirmación anterior «como máximo un duplicado» (QA H-01).
- El estado guarda **hash** de la identidad del correo: HMAC-SHA-256 con una **sal propia de la instancia** (Proposed, F-14), no un SHA-256 sin sal; el `Message-ID` en claro no se guarda ni se registra (QA H-09). Un hash es seudónimo, no anónimo.
- Reconocimiento (R8): ese estado vive en la base de n8n y en las copias de `backup-n8n.sh` (hasta 7 días, H13); contiene hashes, tamaños y estados, nunca contenido. Retención: la del REQ-012-07 (1 000 correos o 90 días), a fijar en el ADR de T10.

**REQ-012-09.** *(Requisito documental, no verificable por test.)* THE buzón SHALL ser **dedicado** a FlowPilot, no el correo personal de nadie.
- CA: el runbook lo exige. Motivo: si «leído» es parte del estado, una persona que abra el correo lo saca de la cola (R4).

### Remitentes y señales de autenticidad
**REQ-012-10.** THE workflow D SHALL descartar los correos cuyo remitente no esté en la lista de remitentes permitidos del buzón, registrando solo `sender_not_allowed`.
- CA: sin lista configurada, D **no entrega nada** (cerrado por defecto).
- CA: la lista admite direcciones exactas y dominios; la comparación ignora mayúsculas; `@proveedor.ch` acepta `a@proveedor.ch` y, solo si la regla lo dice, subdominios; **nunca** `evilproveedor.ch` (se compara el dominio completo o con punto delante).
- CA de parseo de `From` (módulo puro con tests): se evalúa la **dirección** (`addr-spec`), no el nombre visible (`"a@proveedor.ch" <x@evil.com>` se rechaza); con varias direcciones en `From`, se exigen **todas** permitidas; direcciones mal formadas se rechazan.
- La lista contiene direcciones de correo (datos personales): **no va en el JSON versionado ni en el repo**; el mecanismo de configuración lo fija T2 (D6).
- Advertencia en spec y runbook: `From` es falsificable; la lista filtra ruido, no autentica.

**REQ-012-11.** THE workflow D SHALL ofrecer, por buzón, un modo **estricto** que exige `Authentication-Results` con `dmarc=pass` emitido por el `authserv-id` esperado del proveedor, y un modo **normal**.
- Modo estricto: cabecera ausente, de otro `authserv-id` (incluida la inyectada por el remitente), o con `dmarc` ≠ `pass` (`fail`, `softfail`, `none`, `temperror`, `permerror`) → no entregar, `auth_check_failed`.
- Modo normal: solo `spf=fail`, `dkim=fail` o `dmarc=fail` del `authserv-id` esperado bloquean; ausente = desconocido y rige solo REQ-012-10.
- Solo cuenta la cabecera `Authentication-Results` **más reciente (la superior)**, la que añade el servidor receptor (N-12). Si hay **más de una** con el `authserv-id` esperado, el correo se rechaza (`auth_check_failed`): el `authserv-id` es público y un remitente puede inyectar otra con el mismo valor.
- CA: casos de prueba para cada resultado, cabecera ausente, cabecera de otro servidor, cabecera inyectada y dos cabeceras con el `authserv-id` esperado. GreenMail no añade la cabecera: el e2e la fija a mano.
- El modo por defecto se decide cuando exista el buzón real (Pending): hasta entonces, **estricto** si el proveedor añade la cabecera y la verificación lo confirma, **normal** si no. El runbook reconoce que en modo normal el flujo es de confianza media y que la defensa final es la revisión humana (constitución §4.2).

**REQ-012-12.** THE contenido de los PDF SHALL tratarse como no fiable: D no lo abre ni lo interpreta; la app solo lo lee con `pdfjs` (texto, sin fuentes del sistema; `pdf-text.ts:50-56`).
- CA (neutral respecto a D1): ningún nodo de D es `executeCommand` o de código que abra, convierta o previsualice el binario del PDF, salvo el que calcula el SHA-256 y, **solo si D1 = (a)**, la firma; con D1 = (d) la firma la hace el firmador y D solo le pasa los bytes.
- Test en T4: el JSON de D no contiene nodos `executeCommand`; el nodo de código que toca el binario está en una lista fija y su código no contiene más operaciones que hash (y firma si (a)).
- Fuera de alcance: antivirus. Un PDF malicioso contra `pdfjs` es riesgo residual (R6). La defensa es humana (`iban_changed`, `duplicate`, revisión).

### Privacidad (nDSG)
**REQ-012-13.** THE datos que D envía a la app SHALL ser solo el PDF y su nombre de archivo; asunto, remitente, cuerpo y `Message-ID` no salen de n8n.
- CA: el cuerpo de la petición del e2e es byte a byte el adjunto; las únicas cabeceras `x-flowpilot-*` son las tres de REQ-012-05.
- Test (cobertura, `qa-cierres.md` §4): T4 comprueba por estructura que el nodo de envío usa el binario del adjunto como cuerpo y solo las tres cabeceras `x-flowpilot-*`; T8 lo comprueba byte a byte.
- Nota: el nombre del adjunto queda en `documents.original_name` sin plazo (ADR-0013) y puede contener datos personales; es lo que ya ocurre con subida manual y webhook (`lib/intake.ts:48`) (D3).

**REQ-012-14.** THE logs de D y las ejecuciones guardadas de n8n SHALL contener solo ids, contadores y códigos de la lista fija; nunca remitente, asunto, nombre de adjunto, `Message-ID` en claro ni contenido (constitución §5.4).
- La retención se fija **por workflow**, en los ajustes del JSON de D, y no con variables globales de n8n que cambiarían el diagnóstico de A y C (ADR-0008, «Consecuencias (−)»): `saveDataSuccessExecution: "none"`, `saveDataErrorExecution: "none"`, `saveManualExecutions: false`, `saveExecutionProgress: false`.
- Si Vidal prefiere conservar ejecuciones fallidas de D para depurar: máximo **72 h**, con poda explícita, y sabiendo que el backup las conserva hasta 7 días (H13).
- CA: test de estructura sobre esos cuatro ajustes en el JSON de D; test de estructura de que A y C no cambian.
- **Canario de datos personales (F-14):** el e2e envía correos con asunto, remitente y nombre de adjunto **sintéticos y reconocibles** y busca esas cadenas, y el secreto, en la tabla de ejecuciones (copia de D con retención), en los logs del contenedor de n8n y en el estado de D. Solo pueden aparecer en el estado los hashes y tamaños de REQ-012-07; cualquier otra aparición es un fallo.
- Cuerpo y adjuntos en memoria: T2 mide el modo de datos binarios (`N8N_DEFAULT_BINARY_DATA_MODE`) y si algún binario queda en disco; se documenta (Unknown).

**REQ-012-15.** *(Requisito documental, no verificable por test.)* THE retención del correo original SHALL decidirla el dueño del buzón; el runbook recomienda mover o borrar el correo procesado a los 30 días.
- FlowPilot guarda el PDF 90 días (ADR-0005); el correo original puede vivir más en el buzón, fuera de nuestra purga.
- Consentimiento: el espacio que conecta un buzón es responsable de informar a quienes escriben a esa dirección (aviso en el runbook). Con el proveedor `local` no hay salida de datos fuera de Suiza (ADR-0012), así que no se pide consentimiento de IA (constitución §5.2 no aplica mientras no cambie el proveedor).

### Errores y resiliencia
**REQ-012-16.** THE errores propios de D SHALL clasificarse con una **lista cerrada** de códigos: `imap_connect_failed`, `imap_auth_failed`, `sender_not_allowed`, `auth_check_failed`, `attachment_not_pdf`, `attachment_too_large`, `webhook_unauthorized` (401), `webhook_rate_limited` (429), `webhook_rejected` (413/415), `webhook_unavailable` (5xx o sin respuesta) y `quarantined`.
- CA: el JSON solo emite códigos de esa lista (test de estructura). `attachment_limit` deja de ser un código: los excedentes se aplazan, no fallan (REQ-012-03).
- Estos errores ocurren **antes** de que exista una ejecución, así que no pueden usar `/api/executions/{id}/failed` (H9). Se avisa por el workflow C vía `/api/engine-errors` con el código como nombre de nodo (el regex lo admite). No se añaden códigos ni rutas a la API (D5). Mecanismo exacto (p. ej. terminar la ejecución de D con error deliberado en un nodo cuyo nombre es el código para disparar C): Proposed, a confirmar en T2.
- **Limitación declarada (QA N-10):** `/api/engine-errors` solo hace `console.error` del cuerpo (que incluye el nombre del nodo) y `notifyEngineError` envía por ntfy únicamente «ejecución X, workflow Y» (`lib/server/notify.ts:27-29`), **sin el nodo**. Por tanto el código solo es legible en el log de Vercel; el aviso ntfy dice que D falló, no por qué. D5 prohíbe cambiar la API aquí; si Vidal quiere el código en el aviso, es un cambio de API aparte.
- **Orden (N-04):** D avisa **al final de la pasada, después de persistir el estado** y de haber procesado todos los adjuntos pendientes; el error deliberado que dispara C nunca corta entregas ni escritura de estado. Si el aviso falla, el estado conserva `quarantined` con marca de aviso pendiente y se reintenta en la pasada siguiente.
- **CA del orden (F-10):** (i) con C caído o el aviso fallando, las entregas pendientes se completan y el estado persiste; (ii) el estado queda escrito aunque la ejecución de D termine con error deliberado (depende de R14, Unknown en T2); (iii) caso e2e en REQ-012-23.
- **Avisos sin repetición (F-09):** se avisa **una vez por transición** (entrada en pausa por 401, paso a cuarentena); una pausa que sigue activa vuelve a avisar como máximo cada 24 h. C transmite **un solo código por pasada** (`lastNodeExecuted`): si coinciden varios, prioridad `imap_auth_failed` > `imap_connect_failed` > `webhook_unauthorized` > `quarantined`; los demás quedan en el estado y se avisan en la pasada siguiente.
- Descartes silenciosos (`sender_not_allowed`, `attachment_not_pdf`): no avisan; se **cuentan** en el estado y el runbook dice cómo consultarlos y que una factura legítima de un proveedor que cambia de dominio se perdería de vista (QA H-10). Aviso opcional por ntfy queda fuera de alcance.

**REQ-012-17.** *(Provisional hasta T2.)* IF el servidor IMAP no responde o rechaza las credenciales, THEN THE workflow D SHALL no saturar ni bloquear la cuenta, y SHALL avisar por C tras 3 fallos seguidos.
- CA: con GreenMail parado, como máximo una conexión por minuto (o el equivalente que imponga el mecanismo de D7); al volver, se procesan los correos pendientes.
- CA: tras `imap_auth_failed`, D deja de reintentar hasta que se corrija la credencial (R7).
- **Unknown (T2):** el nodo IMAP trabaja probablemente con conexión persistente (IDLE) y reconexión, sin control de espera ni contador, y un fallo de conexión del trigger puede no crear ejecución (y entonces C no se dispara). El mecanismo real (D7: trigger nativo o programación + lectura) se fija tras T2 y los CA se concretan con él. Hasta entonces este requisito es provisional.

**REQ-012-18.** THE lectura SHALL consultar o reconectar el buzón como máximo una vez por minuto, sea por sondeo o por conexión persistente, y la entrega SHALL respetar el límite de 60/min por fuente.
- CA: ráfaga de 5 correos con 3 PDF distintos: 15 peticiones repartidas sin 429, o con 429 gestionado (adjuntos siguen `pendiente`, pasada siguiente).
- Tope de memoria: T2 fija el máximo de bytes de adjuntos por pasada para no agotar la memoria de n8n (QA H-14); lo que no quepa queda `pendiente`.

### Multi-espacio y configuración
**REQ-012-19.** THE relación SHALL ser una fuente = un buzón = un espacio de trabajo; la configuración de D (host, puerto, TLS, carpeta, `sourceId`, remitentes, tope de MB, modo de autenticidad) SHALL llegar por el mecanismo que fije T2, sin ir en el JSON versionado.
- CA: dos buzones exigen dos instancias de D con configuración propia, nunca un workflow que decida el espacio por el contenido del correo. **Test (T4):** el JSON de D tiene un único destino parametrizado por la configuración del buzón y ninguna expresión que derive `sourceId` o el espacio de `From`, `Subject` ni de los adjuntos.
- CA: un secreto de una fuente solo autoriza ingestas en el espacio de esa fuente (`route.ts:22-27,59-64`); el aislamiento sigue siendo el de RLS y el `workspace_id` de la fuente.
- Se entrega **un** buzón operativo (el de test). La plantilla para un segundo buzón queda fuera, sin criterios de aceptación (QA H-18).

### Entorno y pruebas
**REQ-012-20.** THE `docker/compose.dev.yml` SHALL incluir un servicio `mail-test` (GreenMail) bajo el perfil `mail-test`, con imagen fijada a `greenmail/standalone:2.1.18` (digest a comprobar en T1), puertos solo en `127.0.0.1` para el script del host; n8n lo alcanza por nombre de servicio dentro de la red de compose. `compose.remote.yml` SHALL no contenerlo.
- CA: el job `compose` de CI valida dev **también con `--profile mail-test`** (sin ese perfil `docker compose config` no valida el servicio) y valida remoto igual que hoy (H11).
- CA: con el perfil apagado, `docker compose up` de desarrollo no cambia.

**REQ-012-21.** THE `n8n:bootstrap` SHALL tratar las variables de email como **opcionales** y SHALL crear las credenciales de D y publicar D solo si están presentes; D se importa **inactivo** (`"active": false`) y se activa por decisión posterior.
- CA (regresión): sin variables de email, el bootstrap actual pasa intacto, en dev y en remoto, con A y C como hoy.
- CA: con variables presentes pero cortas o ausentes a medias, falla sin imprimir valores.
- CA: `WORKFLOW_IDS` se separa en una lista **base** (A y C, siempre) y una lista **opcional** (D, solo con variables de email); el test existente `su id está en la lista que publica el script` (`tests/unit/n8n-workflows.test.ts:46-48`) se adapta para exigir pertenencia a base ∪ opcional (N-08).
- La activación de D en remoto es decisión posterior (constitución §1.3).

**REQ-012-22.** THE test de estructura SHALL cubrir D con las reglas propias, sin debilitar las de A y C, y sin presuponer quién firma (D1).
- **Clasificación explícita (N-08):** el test mantiene una **lista fija de ficheros que llaman a la API con el token de servicio** (`documents-a.json`, `errors-c.json`), y comprueba que A y C pertenecen a ella; todo fichero nuevo fuera de esa lista se trata como «workflow de entrada» y no puede usar `fpCredApi0000001` hacia el webhook ni hacia ningún destino.
- CA en D: sin `Bearer`, sin `retryOnFail`, `timeout` 300000, `errorWorkflow` igual al id de C (hoy no hay CA de que D lo declare), y el nodo de envío apunta a un destino **parametrizado** (el webhook `/api/webhooks/<uuid o variable>` si D1 = (a); la URL del firmador en la red de compose si D1 = (d)); el test acepta solo uno de los dos según la decisión registrada.
- CA: el JSON de D no contiene secretos, `Bearer`, hex ≥ 32, cuerpo, asunto ni remitentes en claro; usa credenciales solo por `id` y `name`; los cuatro ajustes de retención de REQ-012-14; solo códigos de REQ-012-16.
- CA: A y C pasan intactos con las reglas actuales.

**REQ-012-23.** THE prueba e2e SHALL ejecutarse sin red externa: GreenMail + n8n + un servidor HTTP local que implementa el contrato del webhook con `verifySignature` y registra solo longitud, SHA-256 y cabeceras.
- Casos mínimos: correo **sin** `Message-ID` (dos distintos, y el mismo reentregado); **entrega colgada** (el doble tarda 90 s por adjunto, con 5 adjuntos, y se lanza otra pasada a los 6 min: una sola entrega por adjunto, REQ-012-25); **reinicio de n8n con el cerrojo tomado**: la entrada se reanuda en menos del TTL del cerrojo; **caída breve de la app** que no manda la cola a cuarentena y se recupera (REQ-012-24); **pausa por 401 de más de 24 h** (fuente desactivada) y reanudación: ningún adjunto va a cuarentena (REQ-012-24); **orden aviso → estado** (REQ-012-16): C caído, entregas completas y estado persistido; **bytes descargados** con un adjunto en espera (REQ-012-07); **rescate** (REQ-012-26); estado persistido tras reiniciar n8n; **canario de datos personales** (REQ-012-14); 1 PDF válido → 202; 3 PDF distintos; mismo PDF dos veces en el mismo correo (un envío); dos correos con el mismo PDF en ráfaga (dos envíos, ambos 202); sin PDF; adjunto no PDF; remitente no permitido; `From` con nombre visible falso; `Authentication-Results` fail/ausente/inyectada; PDF de 5 MB (cuarentena sin reintento); correo con PDF grande + PDF válido (el válido se entrega una vez y el grande no se reintenta); firma rechazada; servidor devolviendo 500 y 429; servidor caído y vuelto a levantar; GreenMail caído y vuelto a levantar; búsqueda del secreto en ejecuciones (copia de D con retención) y en logs del contenedor de n8n tras un fallo (REQ-012-06); cuerpo de la petición byte a byte igual al adjunto y solo las tres cabeceras `x-flowpilot-*` (REQ-012-13).
- El script de e2e vive en `scripts/`, ámbito que `AGENTS.md` no asigna a `qa` (`tests/**`): **requiere reparto**. Se lanza con `npm run test:email-e2e`, fuera del CI por defecto (necesita Docker y n8n). Incorporarlo a CI queda como decisión posterior. Nunca habla con Supabase, Vercel ni un buzón real.

**REQ-012-24.** THE workflow D SHALL poner en **cuarentena** un adjunto solo cuando incumpla un límite no recuperable (`attachment_too_large`) o cuando lleve **24 h de fallos transitorios** desde su `primer_fallo` (N-02, F-02, F-03).
- **El plazo no corre durante una pausa:** al salir de una pausa por 401 (primer 202 tras la pausa) y al rescatar (REQ-012-26), `primer_fallo` y la espera creciente de los adjuntos afectados se **reinician**. Así, una fuente desactivada 30 h y reactivada no manda a cuarentena un adjunto que ya tenía un fallo anotado.
- Entre intentos de un mismo adjunto, espera creciente (1, 2, 4, 8 … hasta 60 min). 429 y 401 no anotan fallo (REQ-012-07).
- **Se elimina la regla «3 adjuntos = caída de la app»** de la versión anterior (F-03): chocaba con persistir tras cada adjunto, no se podía evaluar con «un adjunto por ejecución» y, si fallaban 3 adjuntos por su propio contenido, dejaba sin entregar a los válidos. Una caída de menos de 24 h ya no manda nada a cuarentena por el plazo.
- **Los «5 intentos» de la versión anterior se proponen eliminar** (F-03, simulación): con esas esperas se alcanzan en unos 15 min, así que nunca ataban y solo mandaba el plazo de 24 h. Queda como Propuesta (D10); la alternativa descartada es conservar «5 intentos y 24 h».
- Cuarentena = el adjunto pasa a `cuarentena`, el correo se marca leído solo cuando todos sus adjuntos son terminales, se registra `quarantined` con el código de causa y se avisa por C (orden y límites de REQ-012-16). El correo **sigue en el buzón**.
- Valores de 24 h y 60 min (y los 90 días del estado): Proposed, a confirmar con Vidal.
- CA: un PDF grande + un PDF válido no generan bucle: el válido se entrega una vez, el grande va a cuarentena en la primera pasada, el correo se marca leído y no se vuelve a tocar.
- CA: un 5xx persistente en un adjunto produce un intento por cada espera creciente (nunca más de 60/min por fuente) y solo llega a cuarentena pasadas 24 h (en test, el plazo se reduce a segundos por configuración).
- CA: app caída 10 min con 20 adjuntos pendientes: ninguno va a cuarentena y todos se entregan al volver.
- CA: un adjunto con un fallo, pausa por 401 de 30 h, reanudación y 4 fallos rápidos **no** va a cuarentena.

**REQ-012-25.** THE workflow D SHALL ejecutar **una sola pasada a la vez** por buzón, **con cerrojo por la pasada completa** (lectura, filtrado, entrega, persistencia y aviso), y SHALL persistir el estado **tras cada adjunto** (entregado o fallo anotado), antes de enviar el siguiente (N-03).
- **Cerrojo con latido (F-01):** caducidad (TTL) ≥ 300 s + margen (Proposed: 360 s), **renovada antes de cada envío y tras cada adjunto**. Si D muere, el cerrojo caduca en menos de un TTL y la entrada **no queda bloqueada** más que eso.
- **Pasada acotada (F-01):** como máximo 10 adjuntos **y un presupuesto de 15 min** (Proposed); lo que no quepa queda `pendiente` para la pasada siguiente. Con el `timeout` de 300 s por llamada, 10 adjuntos podrían tardar unos 50 min si no se acotara.
- La exclusión mutua concreta la fija T2 (concurrencia 1 del workflow o cerrojo en el estado). Si T2 muestra que n8n solo persiste el estado al terminar la ejecución, D procesa **un adjunto por ejecución**; entonces el cerrojo de la pasada completa se sustituye por un cerrojo por ejecución y el presupuesto aplica entre ejecuciones.
- CA e2e: pasada de 5 adjuntos con respuesta de 90 s cada uno y una segunda pasada lanzada a los 6 min: ningún adjunto se entrega dos veces.
- CA e2e: reiniciar n8n con el cerrojo tomado no bloquea la entrada más de un TTL y no reentrega lo ya entregado.
- Unknown (T2): concurrencia, cuándo persiste n8n el estado estático, y si lo persiste en ejecuciones que terminan con error.

**REQ-012-26.** THE sistema SHALL permitir **rescatar desde cuarentena** un adjunto y **reanudar una pausa por 401** sin tocar la base de la app.
- **Cuarentena por tamaño o por plazo agotado:** rescate = devolver el adjunto a `pendiente` con `primer_fallo` y espera reiniciados (REQ-012-24). Una cuarentena por tamaño solo se rescata si ha subido el tope efectivo; si no, la vía es subir el PDF desde `/panel/[id]` (propietario y editor).
- **Pausa por 401:** se reanuda **sola** con la prueba cada 15 min en cuanto la app responde 202 (REQ-012-07); el rescate manual solo **adelanta** esa prueba. Una pausa **no** produce cuarentena (se corrige la contradicción de la versión anterior, F-05).
- **Mecanismo (Unknown hasta T2):** editar el estado estático de D. **Plan B:** una ejecución manual de D con parámetro `rescatar` y la lista de claves, si T2 muestra que el estado no es editable. El runbook indica **pausar o desactivar D antes de editar** el estado, porque si una pasada escribe a la vez gana la última escritura (F-11).
- CA e2e (a): un adjunto en cuarentena por plazo agotado (plazo de test de segundos y app caída), con la app ya recuperada y tras rescatar, se entrega **una sola vez**.
- CA e2e (b): con la fuente desactivada, D entra en pausa por 401 y avisa una vez; al reactivar la fuente, se reanuda sola sin rescate y sin cuarentena.

## Qué se necesita del buzón real (Pending, lo aporta Vidal)
Nada de esto se pide ni se guarda en el repo. Los valores van solo a `docker/.env` (permisos `600`) o al mecanismo de configuración que fije T2, y se importan a n8n con `n8n:bootstrap`.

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
**GreenMail** (`greenmail/standalone:2.1.18`): SMTP + IMAP + POP3 en un contenedor, solo dev, sin coste (H12, Verified por el QA independiente). **Mailpit** solo ofrece POP3 y **MailHog** no ofrece IMAP: descartados como buzón de lectura. **Unknown hasta T1:** variables exactas para crear usuarios y enlazar a `0.0.0.0` dentro del contenedor (de memoria `GREENMAIL_OPTS=-Dgreenmail.setup.test.all -Dgreenmail.hostname=0.0.0.0 -Dgreenmail.users=…`), licencia (Apache-2.0 de memoria, no comprobada) y consumo de RAM de la JVM. Credenciales de test sintéticas, nunca reutilizadas.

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
| Correo sin `Message-ID` o con uno repetido | Identidad por `UIDVALIDITY + UID` o por cabeceras estables, con el nivel guardado en la entrada (REQ-012-07) |
| Caída de la app (minutos u horas, < 24 h) | Cada adjunto sigue `pendiente` con espera creciente; sin cuarentena (REQ-012-24) |
| Entrega colgada mientras llega otra pasada | Cerrojo con latido; una sola pasada a la vez (REQ-012-25) |
| Mismo PDF dos veces **en un correo** | Un solo envío por SHA-256 (REQ-012-05); el resto `descartado`. Si el original va a cuarentena, el duplicado no se entrega y se rescata con el original (N-09) |
| Mismo PDF en dos correos distintos | Se entregan los dos, con firmas distintas; `duplicate` lo marca en revisión (REQ-012-05) |
| PDF protegido o corrupto | Se entrega; la app lo reintenta 4 veces y termina `fallido` (H10). Visible en Ejecuciones |
| PDF escaneado sin texto | Se entrega; revisión con `no_text_layer` (spec 006) |
| PDF > tope + PDF válido en el mismo correo | El válido se entrega; el grande a cuarentena; correo marcado; sin bucle |
| Más de 10 PDF en un correo | 10 por pasada; el resto `pendiente` y se entregan en pasadas siguientes |
| Nombre de adjunto con rutas o caracteres de control | `safeFileName` de la app lo normaliza |
| Correo >20 MB en total | Unknown el límite de memoria de n8n; T2 fija un tope de bytes por pasada |
| Reloj de n8n desfasado más de 300 s | 401; `webhook_unauthorized` y aviso |
| Secreto rotado en el panel | 401 hasta actualizar el secreto donde lo guarde quien firme; el runbook lo cubre |
| Fuente desactivada o secreto rotado | 401: la pasada se corta; tras 3 pasadas D se pausa, avisa una vez y prueba cada 15 min; se reanuda sola al corregir (REQ-012-07, -26); ni cuarentena ni plazo corriendo durante la pausa (REQ-012-24) |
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
2. **Lógica de filtrado:** allowlist, parseo de `From`, `Authentication-Results`, tamaño, estado por adjunto, clave sin `Message-ID`, clasificación de fallos, plazo y cuarentena viven en un módulo puro (`n8n/lib/`) con tests de caso válido, inválido y límite. **Test de sincronía (QA N-11):** un nodo Code de n8n no puede importar módulos del repo, así que el código embebido en el JSON se **genera** desde el módulo y un test falla si el JSON y el módulo difieren (comparación del código generado con el embebido). La forma exacta la fija T2.
3. **Bootstrap:** tests de `buildCredentials` con variables opcionales y regresión sin ellas (REQ-012-21).
4. **e2e con buzón local:** REQ-012-23, con evidencia en `docs/qa/`.
5. **Compose:** `docker compose config` en CI, también con `--profile mail-test` (REQ-012-20).
6. **Sin tests RLS nuevos** mientras no haya migración.
7. **Cobertura de requisitos que antes no tenían test (QA §4):** REQ-012-12 y -13 por estructura en T4 y byte a byte en T8; REQ-012-19 por estructura en T4; REQ-012-17 y -18 con casos unitarios del módulo en T4 y e2e en T8; REQ-012-25 y -26 en T8.
8. **Buzón real:** nada hasta que Vidal lo pida; prueba manual con un correo propio.

## Decisiones de Vidal
La columna «Decisión» es **Propuesta**: no vale hasta que Vidal la apruebe. **D1 y D7 no se deciden hasta tener los resultados de T1 y T2.** D10 (cuarentena) y D9 también son de Vidal.

| # | Pregunta | Decisión | Alternativa descartada |
|---|---|---|---|
| D1 | ¿Quién firma el HMAC si §2.3 y ADR-0001:13 dicen que n8n nunca recibe claves? (tabla de trade-offs abajo; **decisión de Vidal tras T1 y T2**; elegir (d) o (b) **reabre el plan como 012-bis**) | **Propuesta condicionada al resultado de T2:** (a) si T2 demuestra que n8n firma **sin abrir `$env` global** ni dejar el secreto en JSON o ejecuciones → (a), con ADR que aclare §2.3 «acotada a secretos de fuente de un solo espacio». Si exige abrir `$env` → **(d) firmador mínimo** en contenedor aparte. (b) queda tercera opción | (b) endpoint propio con token de servicio: cumple §2.3 al pie de la letra pero cambia API y base, se salta HMAC y replay y se aparta del enunciado. (c) servicio puente en `worker/` ya **descartada**: solo mueve la clave y mete IMAP en el worker |
| D2 | ¿Qué buzón de test local? | **Propuesta: GreenMail 2.1.18**, perfil `mail-test` | Mailpit (solo POP3) y MailHog (sin IMAP): sin IMAP no sirven |
| D3 | ¿Qué sale del correo hacia la app? | **Propuesta: solo el PDF y su nombre de archivo**; asunto, remitente y `Message-ID` se quedan en n8n | Enviar remitente como metadato: exige columna nueva y amplía datos personales sin plazo (ADR-0013) |
| D4 | ¿Cómo se marca lo procesado? | **Propuesta: estado por adjunto en n8n y correo marcado leído cuando todos sean terminales**; buzón dedicado; mover o borrar lo decide el dueño | Mover siempre a «Procesadas»: más estados, y el nodo quizá no lo soporta (Unknown) |
| D5 | ¿Se garantiza unicidad en la ingesta? | **Propuesta: no.** Idempotencia en D (estado por adjunto) y red de seguridad `duplicate` en revisión; sin cambios de API ni de códigos | Índice único en `ingest_document`: correcto a largo plazo, pero exige migración y cambio de contrato |
| D6 | ¿Tipo de fuente `email` y remitentes en la base? | **Propuesta: no.** `kind='webhook'`, remitentes en la configuración de n8n, cero migraciones; coste conocido: origen «Webhook» en la lista | Migración aditiva con `kind='email'`, columna de remitentes y selector DE/EN/ES |
| D7 | ¿Cómo se lanza la lectura? | **Propuesta: depende de T2.** Programación + lectura es **obligatoria** si el nodo IMAP nativo no re-emite correos pendientes (sin pasadas de barrido no hay reintentos, REQ-012-07); nodo nativo solo si T2 demuestra que cumple REQ-012-07, -17 y -25 | Fijarlo ya sin conocer el nodo |
| D8 | ¿OAuth para Microsoft 365 o Gmail? | **Propuesta: fuera de alcance**; contraseña de aplicación; si el buzón real lo exige, nueva decisión | Implementar OAuth sin buzón real que probar |
| D10 | ¿Cuándo va un adjunto a cuarentena por fallos transitorios? | **Propuesta: solo por plazo de 24 h de fallos desde el primer fallo, que no corre durante pausas; sin mínimo de intentos y sin la regla «3 adjuntos = caída»** | Mantener «5 intentos y 24 h» más la regla de 3 adjuntos: los 5 intentos nunca atan (~15 min) y la regla de 3 deja sin entregar a los válidos |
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
| Incógnita técnica | Si n8n puede firmar con un secreto que no esté en el JSON ni en `$env` global (T2) | Ninguna técnica | Contenedor, secreto como archivo montado, red de compose, imagen mínima sin root. **Costes añadidos (QA):** el firmador necesita su propia autenticación frente a n8n (si no, cualquier contenedor de la red pide firmas) y recibe los PDF completos |
| Esfuerzo y plan | Medio, con riesgo en T2; cabe en este plan | Alto; plan 012-bis | Medio-alto; **plan 012-bis** con tareas para construir el firmador, probarlo y ponerlo en `compose.remote.yml` (no caben en las 10 de este plan) |

**Recomendación:** decidir tras T1 y T2. Con el conocimiento actual, (a) solo es aceptable si no abre `$env` global; en caso contrario (d). (b) es plan C. Cambiar la constitución exige ADR aprobado por Vidal (`docs/constitution.md:3`).

## Diferencias detectadas
Anotadas, **no resueltas**; Vidal decide.

| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Quién tiene claves | Constitución §2.3 (`docs/constitution.md:14`) enumera «claves de IA, de CRM y `service_role`» y añade «n8n nunca recibe claves»; ADR-0001:13 lo generaliza | ADR-0007:11-12: el secreto de fuente solo vive cifrado en la app; firmar desde n8n lo expone. Es una **ambigüedad** que un ADR aclara, no un choque literal | D1 |
| Migraciones aditivas | ADR-0012 §2 (`docs/adr/0012-mvp-orquestado.md:11`): Claude aplica en Zúrich, sin preguntar, las que «solo añaden objetos», e informa después | `AGENTS.md` regla 5 (línea 10): nunca aplicar migraciones en remoto sin petición explícita. Además, ampliar un CHECK no es solo añadir. **Se reconoce la contradicción y no se elige**: con D6-a no hace falta migración | D6 |
| Test de estructura de workflows | `tests/unit/n8n-workflows.test.ts:38-43`: todo nodo HTTP de cualquier workflow usa el token de servicio | D llama a un webhook con firma | REQ-012-22 |
| «Errores con código de lista fija» | ADR-0008:14-15 y `failureCodes` (`orchestration.ts:8`): 3 códigos ligados a una ejecución | Los fallos de entrada ocurren antes de que exista ejecución | REQ-012-16, D5 |
| Reintentos en un solo sitio | ADR-0008:4 y «Consecuencias (+)»: «reintenta la cola» y la política de reintentos «vive en un solo sitio»; sin reintentos dentro de n8n | D reintenta y pone en cuarentena **antes** de que exista ejecución ni job en la cola (REQ-012-07, -24); no hay cola de la app que lo haga. No se resuelve: se justifica en el ADR de T10 (reintento de entrada, previo a toda ejecución) | REQ-012-24 |
| Constitución §4.4 | La app no depende de n8n para guardar datos | Aquí n8n es la **entrada**: sin n8n no entra nada nuevo; el correo espera en el buzón | REQ-012-07 |
| Comentario de `pdf-text.ts:46` | «el proveedor lo trata como documento sin texto» | `MEMORY.md:78` y spec 006: la excepción se propaga y reintenta (confirmada por el QA, H-17) | Solo documental; lo corrige quien toque ese archivo |
| Límite de tamaño | `WEBHOOK_MAX_FILE_MB` por defecto 10 y bucket de 10 MB (`document_intake.sql:322`) | Tope efectivo en Vercel: 4 MB (`lib/env.ts:68`) | REQ-012-04 usa 4 MB |

## Cierre de la 2.ª revisión (`qa-cierres.md`) y 3.ª pasada (`qa-tercera-pasada.md`)
Solo se marca «Corregido en el texto» lo que ya está escrito arriba; todo lo que dependa de n8n 2.46.2 sigue **Unknown hasta T2**. Las etiquetas N-xx son las de `qa-cierres.md`.

| Hallazgo | Estado | Dónde |
|---|---|---|
| N-01 `Message-ID` ausente o repetido; F-04, F-08 | Corregido en el texto: clave con tamaño (sin SHA-256), tres niveles guardados con la entrada, sin descarga de adjuntos en espera | REQ-012-07 |
| N-02 plazo, 401 y 429, recuperación; F-02, F-03 | Corregido en el texto: plazo de 24 h que no corre durante pausas, sin regla de 3 adjuntos; los valores son **Propuesta** (D10) | REQ-012-07, -24 |
| N-03 solapamiento y fuentes de duplicado; F-01, F-06 | Corregido en el texto: cerrojo con latido por pasada completa, pasada acotada, cinco fuentes de duplicado. Mecanismo y persistencia de n8n, Unknown | REQ-012-08, -25 |
| N-04 orden aviso por C y estado; F-10 | Corregido en el texto con CA y caso e2e (el CA (ii) depende de R14, Unknown) | REQ-012-16, -23 |
| N-05 «ciclo» presupone sondeo | Corregido en el texto: «pasada» y D7 dependiente de T2 | Vocabulario, REQ-012-07, -17, -18, D7 |
| N-06 CA vacuo con retención `none` | Corregido en el texto | REQ-012-06 |
| N-07 REQ-12 y -22 presuponían (a); (d) sin tarea | Corregido en el texto: CA neutrales; elegir (d) o (b) **reabre el plan como 012-bis** | REQ-012-12, -22, D1, `plan.md` |
| N-08 test de estructura y `WORKFLOW_IDS` | Corregido en el texto | REQ-012-21, -22 |
| N-09 dedupe y contradicción REQ-05 frente a REQ-07/08; F-07 | Corregido en el texto: dedupe solo dentro del correo | REQ-012-05, -07, -23, casos límite |
| N-10 el aviso por C no lleva el código | **Limitación declarada**, no resuelta (D5 prohíbe tocar la API); F-09 limita avisos repetidos | REQ-012-16 |
| N-11 orden T1/T2 y sincronía del módulo | Corregido en el texto | Validación, `tasks.md` |
| N-12 varias `Authentication-Results` | Corregido en el texto | REQ-012-11 |
| F-05 REQ-26 contradice REQ-07 | Corregido en el texto: pausa 401 sin cuarentena, CA en dos casos; mecanismo de rescate **Unknown** con plan B | REQ-012-26 |
| F-11 rescate mientras corre una pasada | Corregido en el texto (runbook: pausar D antes de editar) | REQ-012-26 |
| F-12 ADR-0008 reintentos en un solo sitio | Anotado en «Diferencias detectadas», sin resolver | Diferencias, ADR de T10 |
| F-13 tareas | Corregido en `tasks.md` | `tasks.md` |
| F-14 canario de datos personales, plazo y sal del estado | Corregido en el texto; sal y 90 días son Propuesta | REQ-012-08, -14 |
| F-15 referencias N-xx | Corregidas | Esta tabla y REQ-012-13 |
| REQ-012-12, -13, -19 sin test; T8 en `scripts/` | Corregido en el texto | Validación punto 7, REQ-012-23, `tasks.md` |

## Cierre de hallazgos del QA (1.ª revisión)
| Hallazgo | Respuesta en esta revisión |
|---|---|
| H-01 (bloqueante) | REQ-012-07, -08, -24, -03, -04; se elimina «como máximo un duplicado» |
| H-02 | REQ-012-03 y -05: dedupe por SHA-256 y espera ≥ 1,1 s; caso e2e |
| H-03 | REQ-012-06, -19 y D1 reformulada con (a), (b), (d); T2 antes de decidir |
| H-04 | REQ-012-01 reformulado con la limitación |
| H-05 | REQ-012-14: retención por workflow con cifras (72 h opcional, backup 7 días), D9 |
| H-06 | REQ-012-10 y -11: parseo de `From`, dominio completo, modo estricto `dmarc=pass` con `authserv-id` |
| H-07 | REQ-012-21: variables opcionales, D inactivo, regresión |
| H-08 | REQ-012-16 (`imap_auth_failed` añadido, lista cerrada) y -17 (provisional hasta T2) |
| H-09 | REQ-012-08: hash del `Message-ID`, acotado, reconocido en backups |
| H-10 a H-18 | Descartes silenciosos y tope de bytes por pasada (REQ-012-16, -18); bytes decodificados (-04); coste de UI en D6; EARS: REQ-012-09 y -15 marcados documentales; REQ-012-12 complementado; «segundo buzón» sin CA; citas `route.ts:56-57` y `service-auth.ts:29` corregidas |

## Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | n8n 2.46.2 no puede firmar HMAC sin abrir `$env` global o dejar el secreto en JSON o ejecuciones | Unknown | T2 antes de D1; si falla, (d), que reabre el plan |
| R2 | El nodo IMAP marca como leído al leer, antes de entregar | Unknown | T2; el estado por adjunto gobierna, con «no marcar» si hace falta |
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
| R14 | n8n persiste el estado estático solo al terminar la ejecución, o no en ejecuciones con error | Unknown | REQ-012-25: un adjunto por ejecución si T2 lo confirma |
| R15 | Pasadas solapadas duplican entregas | Unknown (concurrencia de n8n) | REQ-012-25 y e2e de entrega colgada |
| R16 | Valores de plazo y espera (24 h, 60 min), del presupuesto de pasada (15 min), del TTL del cerrojo (360 s) y del estado (90 días) mal calibrados | Proposed | Vidal los confirma al aprobar; configurables; en test se reducen |
| R17 | n8n no permite leer solo la estructura del mensaje: cada pasada descargaría adjuntos en espera (≈ 5,7 GB/día con un PDF de 4 MB y una pasada por minuto) | Unknown | REQ-012-07: plan B de pasadas solo cuando vence un adjunto |
| R18 | El latido del cerrojo depende de poder escribir el estado a mitad de ejecución | Unknown | T2; si no, un adjunto por ejecución (REQ-012-25) |
| R13 | El cuerpo del correo pasa por memoria de n8n | Unknown | T2; documentado como limitación (REQ-012-01) |

## Plan y tareas
Ver `plan.md` y `tasks.md` (10 tareas en dos fases; la fase 2 no empieza hasta que Vidal decida D1 y D7).

---
© 2026 VIDAL ECOSYSTEM.
