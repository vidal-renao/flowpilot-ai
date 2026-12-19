# QA · Spec 012 · T1 · Buzón de test GreenMail 2.1.18 (REQ-012-20, D2)

- **Fecha:** 2026-12-19 · **Agente:** `devops` (T1 de `specs/012-entrada-por-email-imap/tasks.md`) · **Rama:** `feat/012-entrada-por-email-imap`.
- **Revisión:** **revisión propia**. **No es una revisión independiente**; la independiente (`qa`) queda **Pending**.
- **Alcance:** solo evidencia y notas. No se tocó `docker/compose.dev.yml`, `docker/compose.remote.yml`, CI, `n8n/`, código ni migraciones (eso es T5).
- **Limitación del entorno (importante):** el CLI de Docker existe pero **no hay daemon** (`/var/run/docker.sock` ausente). **No se arrancó la imagen `greenmail/standalone:2.1.18`**. Lo verificado es el **JAR oficial** (el mismo `greenmail-standalone-2.1.18.jar` que empaqueta la imagen) ejecutado con Java 21 (`OpenJDK 21.0.13.1`, la misma versión que usa el Dockerfile: Zulu 21.0.13.1 JRE headless).
- Todos los usuarios, claves y dominios son ficticios (`ana`, `pwd-test-t1`, `t1.test`); ningún secreto real.

## 1. Resultado resumido

| # | Punto de T1 | Estado | Resumen |
|---|---|---|---|
| 1 | Guion en rojo primero | **Verified** | Sin servidor: `ROJO: connect ECONNREFUSED 127.0.0.1:3025`, salida 1 |
| 2 | Variables de usuarios y `0.0.0.0` | **Verified** (JAR) · **Unknown** (imagen) | El JAR acepta `-Dgreenmail.users`, `-Dgreenmail.hostname=0.0.0.0`, `-Dgreenmail.setup.test.*`; `GREENMAIL_OPTS` es de `run_greenmail.sh`/Dockerfile de `master`, no ejecutado |
| 3 | Correo con PDF por SMTP → IMAP, adjunto intacto | **Verified** | SHA-256 idéntico (700 B y 5 000 016 B); guion en verde |
| 3b | Flag `\Seen` observable (dato para T2) | **Verified** | `BODY.PEEK[]` no lo pone; `BODY[]` sí; `STORE -FLAGS (\Seen)` lo quita |
| 4 | RAM | **Verified** (proceso JVM) · **Pending** (contenedor) | Reposo 131–145 MB, pico 155–224 MB RSS; `-Xmx128m` basta |
| 5 | Licencia | **Verified** (POM y NOTICE del JAR) · **Unknown** (LICENSE en GitHub) | Apache-2.0 declarada; dependencias EPL-2.0 (Jakarta Mail/Jersey) |
| 6 | Digest de `greenmail/standalone:2.1.18` | **Verified** por API de Docker Hub · **Pending** contraste con el registro | `sha256:11ba29c2…a73a` (índice multi-arquitectura); el registro respondió 429 |
| 7 | n8n alcanza GreenMail por nombre de servicio | **Unknown** | Sin Docker no se puede probar; diseño propuesto en §9 |
| 8 | `compose.remote.yml` sin tocar | **Verified** | `git status --short` limpio salvo esta nota |

## 2. Guion de prueba (rojo → verde)

Fuera del repo (scratchpad, desechable): `/tmp/claude-0/s/847178001754/scratchpad/t1-012/t1-mail-test.mjs`. Se copia entero en el Anexo A porque el scratchpad se puede borrar. Sin dependencias (solo `node:net`, `node:fs`, `node:crypto`), Node 22. Hace: SMTP con adjunto PDF en base64 → IMAP `LOGIN`/`SELECT INBOX` → lee flags antes y tras `BODY.PEEK[]`, `BODY[]` y `STORE -FLAGS (\Seen)` → extrae el adjunto y compara SHA-256. Fixture de entrada: `tests/eval/fixtures/recibo-minimo.pdf` (solo lectura) y un PDF sintético de 5 MB aleatorio (`head -c 5000000 /dev/urandom` con cabecera `%PDF-1.4`, en el scratchpad).

**Rojo (sin servidor):**
```
$ node t1-mail-test.mjs 127.0.0.1 3025 3143 ana pwd-test-t1 ana@t1.test tests/eval/fixtures/recibo-minimo.pdf
ROJO: connect ECONNREFUSED 127.0.0.1:3025        → exit=1
```
Razón correcta: no hay nada escuchando.

**Verde (JAR 2.1.18 arrancado con las opciones del §4):**
```
SMTP entrega: 250 OK
SHA-256 original : b3620a1f8dd5f6bcb67dccfdbd8717820e2387ee57a8572d7510ff5b0d7c795f 700 bytes
SHA-256 recibido : b3620a1f8dd5f6bcb67dccfdbd8717820e2387ee57a8572d7510ff5b0d7c795f 700 bytes
flags: antes= | tras PEEK= | tras FETCH BODY[]=\Seen | tras -\Seen= | * SEARCH 1
VERDE en 539 ms                                   → exit=0
```
También en verde conectando por la IP no-loopback del host (`192.0.2.2`), con lo que el bind `0.0.0.0` queda demostrado. Con clave incorrecta: `ROJO: LOGIN: a1 NO LOGIN failed. Invalid login/password for user id ana` (el usuario creado por `-Dgreenmail.users` exige su clave).
Con PDF de 5 000 016 B (tres entregas seguidas, `-Xmx128m`): SHA-256 `c5de7d7b…e846` idéntico las tres veces, ≈1,5–1,9 s cada una.

## 3. Origen e integridad del JAR (Verified)

- Coordenadas: `com.icegreen:greenmail-standalone:2.1.18`, `https://repo1.maven.org/maven2/com/icegreen/greenmail-standalone/2.1.18/greenmail-standalone-2.1.18.jar` (11 039 468 B; `Main-Class: com.icegreen.greenmail.standalone.GreenMailStandaloneRunner`; fecha de las entradas del JAR 2026-12-13, la de la etiqueta Docker).
- SHA-1 publicado `32414ce00cb0adb40f3ce46da21c3147dc85130a` = calculado. SHA-256 publicado `8f019f365616fd530a0ca68460a29bd65df646301f89ac4b762981813f0d1387` = calculado (`sha256sum`).
- Matiz honesto: el hash publicado viene del mismo Maven Central que el JAR; prueba que la descarga no se corrompió, **no** que sea auténtico. Existe `…jar.asc` (firma PGP, HTTP 200) pero **no se verificó** la firma (sin clave de confianza). El GAV y el hash no se contrastaron en un segundo origen.
- Maven Central devolvió 429 a ráfagas (límite por IP); se resolvió con reintentos con espera.

## 4. Variables de usuarios y `0.0.0.0`

**Evidencia del JAR (Verified).** `java -jar greenmail-standalone-2.1.18.jar --help` imprime las opciones aceptadas, entre ellas:
`-Dgreenmail.setup.test.<protocol|all>` (puertos por defecto +3000, bind `127.0.0.1`), `-Dgreenmail.<protocol|all>.hostname=…`, `-Dgreenmail.<protocol>.port=…`, `-Dgreenmail.users=<logon:pwd@domain>[,...]` (con la nota «domain must be DNS resolvable»; en la prueba `t1.test` no hizo falta resolverlo), `-Dgreenmail.users.login=(local_part|email)` (por defecto el login es la parte local), `-Dgreenmail.auth.disabled`, `-Dgreenmail.verbose`, `-Dgreenmail.startup.timeout`.

**Comando usado y arranque real:**
```
java -Xmx256m -Dgreenmail.setup.test.smtp -Dgreenmail.setup.test.imap \
     -Dgreenmail.hostname=0.0.0.0 -Dgreenmail.users=ana:pwd-test-t1@t1.test -jar greenmail-standalone-2.1.18.jar
… Starting GreenMail standalone v2.1.18 using [ServerSetup{port=3025, bindAddress='0.0.0.0', protocol='smtp' …}, ServerSetup{port=3143, bindAddress='0.0.0.0', protocol='imap' …}]
… Starting GreenMail API server at http://0.0.0.0:8080/
```
`/proc/net/tcp` en estado LISTEN: `00000000:0BD1` (3025), `00000000:0C47` (3143) y `00000000:1F90` (8080), todos en `0.0.0.0`. **`-Dgreenmail.hostname=0.0.0.0` junto a `setup.test.*` sí funciona** (la memoria de la spec era correcta; la ayuda del JAR dice «requiere port», pero con `setup.test.*` el puerto ya viene fijado).

**Hallazgos que T5 debe respetar:**
1. **El API HTTP de GreenMail arranca siempre en `0.0.0.0:8080`** (visto en el log aun sin pedir `api`), sin autenticación visible. **No publicar el 8080** en el compose; que quede solo dentro de la red de compose (o, si T8 lo quiere para vaciar buzones, publicarlo solo en `127.0.0.1`). No se probó si se puede desactivar (**Unknown**).
2. **El `Dockerfile` de `master` fija por defecto `GREENMAIL_OPTS="-Dgreenmail.setup.test.all -Dgreenmail.hostname=0.0.0.0 -Dgreenmail.tls.keystore.file=… -Dgreenmail.auth.disabled"`**. Con `auth.disabled` **cualquier usuario/clave entra y se autoprovisiona**. Para que `-Dgreenmail.users` tenga efecto real (y poder probar el rechazo de credenciales), T5 debe **sobrescribir `GREENMAIL_OPTS`** (sin `auth.disabled`); `GREENMAIL_ADDITIONAL_OPTS` solo añade, no quita. Si se sobrescribe, repetir `-Djava.net.preferIPv4Stack=true` solo si se toca `JAVA_OPTS`.
3. `run_greenmail.sh` (fuente `master`): `exec java $JAVA_OPTS $GREENMAIL_OPTS $GREENMAIL_ADDITIONAL_OPTS "$@" -jar …/greenmail-standalone.jar`, con `set -f` y división por palabras: **sin espacios dentro de un valor**. Oculta en el log `-Dgreenmail.users=*` y `*password=*`.
4. La imagen corre como usuario no-root `greenmail`, base `azul-zulu:21.54-21.0.13.1-jre-headless-debian13`, `EXPOSE 3025 3465 3110 3995 3143 3993 8080`.
5. **Unknown:** que el `Dockerfile` de `master` (leído de `raw.githubusercontent.com/greenmail-mail-test/greenmail/master/greenmail-docker/standalone/`) coincida con el de la etiqueta `2.1.18`; no se pudo ejecutar la imagen ni inspeccionar su `Env`. T5 debe comprobarlo con `docker image inspect` o `docker run … env`.
6. Propuesta de valores para T5 (sin probar en contenedor): `GREENMAIL_OPTS: "-Dgreenmail.setup.test.smtp -Dgreenmail.setup.test.imap -Dgreenmail.hostname=0.0.0.0 -Dgreenmail.users=${MAIL_TEST_USER:-ana}:${MAIL_TEST_PASSWORD:?…}@t1.test"` (clave ficticia por `docker/.env`, nunca reutilizada). Se omite `setup.test.all` para no abrir POP3/TLS innecesarios (el keystore de la imagen es de prueba con `changeit`).

## 5. Flag `\Seen` (dato para T2)

Observado por IMAP contra GreenMail 2.1.18 (el mensaje recién entregado no trae flags):

| Operación | `FLAGS` después |
|---|---|
| Estado inicial | vacío |
| `FETCH 1 BODY.PEEK[]` | vacío (no marca leído) |
| `FETCH 1 BODY[]` | `\Seen` |
| `STORE 1 -FLAGS (\Seen)` | vacío; `SEARCH UNSEEN` vuelve a devolver el mensaje |

Esto describe **GreenMail**, no n8n 2.46.2: qué comando emite el nodo IMAP de n8n (¿`BODY[]`, `BODY.PEEK[]`, `STORE +FLAGS`?) y cuándo es **Unknown para T2**. Con `-Dgreenmail.verbose` (JavaMail debug) o con un cliente que registre los comandos se puede ver; no se hizo aquí.

## 6. RAM (Verified para el proceso JVM; Pending para el contenedor)

Medido con `/proc/<pid>/status` (`VmRSS` en reposo a los 8 s del arranque; `VmHWM` = pico tras 30 entregas con PDF de 700 B por SMTP+IMAP). Host de pruebas: 4 CPU, 16 GB; `MaxHeapSize` ergonómico 3,5 GB sin `-Xmx`.

| Configuración | RSS en reposo | Pico (VmHWM) |
|---|---|---|
| `-Xmx128m` | 144 996 kB (≈142 MiB) | 158 816 kB (≈155 MiB) |
| `-Xmx256m` | 145 540 kB (≈142 MiB) | 158 004 kB (≈154 MiB) |
| sin `-Xmx` | 131 692 kB (≈129 MiB) | 155 472 kB (≈152 MiB) |
| `-Xmx128m`, 3 entregas de PDF de 5 MB | — | 224 000 kB (≈219 MiB); sin `OutOfMemoryError` ni excepciones en el log |

Lectura: la JVM ronda 130–160 MB de RSS casi independientemente del `-Xmx` (el resto es metaspace, hilos, JAR de 11 MB mapeado). **Cabe en un límite de contenedor de 384 MiB con `-Xmx128m`** (margen sobre los 219 MiB del peor caso medido) y probablemente en 256 MiB solo con adjuntos pequeños; **no medido dentro de un contenedor** (cgroup, memoria de caché de página y base Debian pueden sumar). Para T5: `mem_limit: 384m` + `-Xmx128m` en `JAVA_OPTS` como punto de partida, **a confirmar con `docker stats`** (Pending). Subir a 512m si T8 envía adjuntos grandes o muchos correos.

## 7. Licencia (Verified el artefacto; Unknown la copia de LICENSE en GitHub)

- POM padre publicado `com.icegreen:greenmail-parent:2.1.18`: `<license><name>Apache 2.0</name><url>https://www.apache.org/licenses/LICENSE-2.0.txt</url>`. Apache-2.0 → uso de test sin coste, sin copyleft sobre FlowPilot; no se redistribuye (solo `docker pull` en dev/CI).
- Dentro del JAR sombreado (`META-INF/NOTICE`, `NOTICE.markdown`): Apache Software Foundation (log4j/slf4j), **Jakarta Mail / Eclipse Angus y Jersey bajo EPL-2.0** (con licencias secundarias GPL-2.0 con Classpath Exception, según su aviso), más FastDoubleParser/Schubfach. Para uso de test no hay obligación operativa; si algún día se redistribuyera la imagen habría que conservar los NOTICE. Esto no es asesoramiento legal.
- **Unknown:** el fichero `LICENSE` del repositorio de GitHub. `raw.githubusercontent.com/greenmail-mail-test/greenmail/{master,release-2.1.18}/{LICENSE,LICENSE.txt,LICENSE.md,license}` devolvió 404 (la spec ya anotaba el mismo 404) y la API de GitHub no está habilitada en esta sesión. La declaración Apache-2.0 sale del POM publicado en Maven Central, no del repositorio.

## 8. Digest de `greenmail/standalone:2.1.18`

- **Registro (`registry-1.docker.io`):** token de `auth.docker.io` obtenido, pero el `GET`/`HEAD` del manifiesto devolvió **HTTP 429** `TOOMANYREQUESTS` («unauthenticated pull rate limit», `ratelimit-remaining: 0;w=3600`, límite 100/h por IP de egreso compartida; 4 intentos con espera). **No se obtuvo `Docker-Content-Digest` del registro.**
- **API de Docker Hub** (`GET https://hub.docker.com/v2/repositories/greenmail/standalone/tags/2.1.18`, HTTP 200):
  - Digest de la etiqueta (índice multi-arquitectura): **`sha256:11ba29c211422f2fcceeec22b963fa7cec888a6737a754bfefaf45ea5098a73a`**, `tag_last_pushed` 2026-12-13T13:00:48Z.
  - `linux/amd64`: `sha256:49de0f820135bc0dbb4470d26da6a3733b27a25a3aa8dc63fae1f45ccf4d4d91` (114 272 239 B); `linux/arm64`: `sha256:94d4893bad6dac64e37fbd1a21f50e76eb4c8264c8a1abb6cbf1bbec264fdad8` (114 297 105 B); otras dos entradas `unknown/unknown` de 1815 B (atestaciones/proveniencia).
- Estado: **Verified por una sola fuente (Docker Hub API)**. **Pending:** contrastar con el registro (`docker buildx imagetools inspect greenmail/standalone:2.1.18`, o `docker manifest inspect`, o `skopeo inspect`) en T5 cuando haya daemon o cuota; solo entonces fijar `greenmail/standalone:2.1.18@sha256:11ba29c2…`. Recomendación: fijar por digest del índice (multi-arquitectura, sirve en x86 y Apple Silicon).

## 9. «Alcance desde n8n por nombre de servicio» (Unknown)

No verificable sin Docker. Diseño propuesto para T5 (REQ-012-20), a **probar en T5/T8**:
- Servicio `mail-test` con `profiles: ["mail-test"]` en `docker/compose.dev.yml`; en la red por defecto del proyecto `flowpilot-dev`, n8n lo resuelve como `mail-test` (DNS de compose). Credencial IMAP de n8n: host `mail-test`, puerto **3143**, sin TLS (el nodo IMAP de n8n debe permitir no-SSL; **Unknown**, es de T2), usuario `ana`.
- Publicación para el host: `127.0.0.1:3025:3025` y `127.0.0.1:3143:3143` únicamente; **no** publicar 8080, 3465, 3993, 3110, 3995.
- Nota: `mail-test` y `n8n` deben estar en la misma red; con el perfil activo y n8n ya levantado sin él, basta `docker compose --profile mail-test up -d mail-test`.
- `depends_on` de n8n hacia `mail-test` **no** (perfil opcional; si n8n dependiera, el perfil apagado cambiaría el arranque, contra el criterio de T5).
- Prueba prevista: `docker compose -f docker/compose.dev.yml --profile mail-test exec n8n sh -c 'wget -qO- --timeout=3 mail-test:3143 || echo fallo'` (el banner IMAP `* OK GreenMail …` indica alcance) — **no ejecutada**.

## 10. Qué debe replicar T5 en `docker/compose.dev.yml`

1. Servicio `mail-test`: `image: greenmail/standalone:2.1.18` (idealmente `@sha256:11ba29c2…a73a` tras contrastar §8), `profiles: ["mail-test"]`, `restart: "no"` o `unless-stopped` (decisión de T5), **solo en dev; nada en `compose.remote.yml`**.
2. `environment`: `GREENMAIL_OPTS` sobrescrito según §4.6 (sin `auth.disabled`, con `-Dgreenmail.hostname=0.0.0.0`), `JAVA_OPTS: "-Djava.net.preferIPv4Stack=true -Xmx128m"`; usuario y clave de test por variables de `docker/.env` (nunca valores reales; `${VAR:?…}` solo si D las exige; documentar en `docker/.env.example` — eso es T7).
3. `ports`: `127.0.0.1:3025:3025` y `127.0.0.1:3143:3143`.
4. Límites: `mem_limit: 384m` (a confirmar con `docker stats`), `cpus: 0.5`; endurecimiento como el `worker` (`cap_drop: [ALL]`, `security_opt: no-new-privileges:true`) **si arranca así** (la imagen escribe logs, no ficheros; `read_only` no probado → Unknown).
5. `healthcheck` (opcional, **no probado**): conexión TCP a 3143; la imagen es Debian slim JRE, no se sabe si trae `bash`/`nc`: comprobarlo antes.
6. CI: variante `docker compose -f docker/compose.dev.yml --profile mail-test config` además de la actual (`ci.yml:88` valida sin perfiles).
7. Verificar en daemon real: `env` de la imagen (¿coincide con el `Dockerfile` de `master`?), banners SMTP/IMAP, el guion del Anexo A contra `127.0.0.1:3025/3143` del host y el alcance desde `n8n` (§9), `docker stats`.

## 11. Pendiente / fuera de alcance

- **Pending:** revisión independiente (`qa`); contraste del digest con el registro; RAM en contenedor; arranque de la imagen real; alcance desde n8n.
- **Unknown (de T2):** qué comandos IMAP emite el nodo de n8n (marcado leído) y si admite conexión sin TLS.
- No se probaron POP3, TLS (IMAPS/SMTPS), STARTTLS ni el API REST de GreenMail.
- Procesos Java arrancados para esta prueba: todos parados por PID (verificado con `ps -p`).

## Anexo A · `t1-mail-test.mjs` (guion usado, íntegro)

```js
// T1 spec 012 · guion desechable: SMTP -> GreenMail -> IMAP con PDF adjunto.
// Uso: node t1-mail-test.mjs <host> <smtpPort> <imapPort> <usuario> <clave> <correo> <ruta.pdf>
// Sin dependencias. Salida 0 = verde; != 0 = rojo. Datos ficticios; no usa red externa.
import net from 'node:net';
import fs from 'node:fs';
import crypto from 'node:crypto';

const [host, smtpPort, imapPort, user, pass, rcpt, pdfPath] = process.argv.slice(2);
if (!pdfPath) { console.error('uso: ver cabecera'); process.exit(2); }
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function session(port, label) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host, port: Number(port) });
    let buf = ''; const waiters = [];
    s.setTimeout(10000, () => { s.destroy(new Error(`${label}: timeout`)); });
    s.on('data', (d) => { buf += d.toString('latin1'); flush(); });
    s.on('error', reject);
    const flush = () => { for (const w of [...waiters]) { const r = w.test(buf); if (r) { waiters.splice(waiters.indexOf(w), 1); const out = buf; buf = ''; w.res(out); } } };
    const waitFor = (test) => new Promise((res) => { waiters.push({ test, res }); flush(); });
    s.once('connect', () => resolve({ s, waitFor, send: (t) => s.write(t) }));
  });
}

async function smtp(raw) {
  const c = await session(smtpPort, 'smtp');
  const code = (re) => c.waitFor((b) => re.test(b));
  await code(/^220 /m);
  c.send('EHLO t1.test\r\n'); await code(/^250 [^\r\n]*\r?\n$/m);
  c.send(`MAIL FROM:<remitente@proveedor.test>\r\n`); await code(/^250 /m);
  c.send(`RCPT TO:<${rcpt}>\r\n`); await code(/^250 /m);
  c.send('DATA\r\n'); await code(/^354 /m);
  c.send(raw.replace(/^\./gm, '..') + '\r\n.\r\n'); const r = await code(/^250 /m);
  c.send('QUIT\r\n'); c.s.end();
  return r.trim();
}

async function imap() {
  const c = await session(imapPort, 'imap');
  let n = 0;
  const cmd = async (t) => { const tag = `a${++n}`; c.send(`${tag} ${t}\r\n`); return c.waitFor((b) => new RegExp(`^${tag} (OK|NO|BAD)`, 'm').test(b)); };
  await c.waitFor((b) => /^\* OK/m.test(b));
  const login = await cmd(`LOGIN ${user} ${pass}`); if (!/ OK/.test(login)) throw new Error('LOGIN: ' + login.trim());
  await cmd('SELECT INBOX');
  const flagsOf = async () => (await cmd('FETCH 1 (FLAGS)')).match(/FLAGS \(([^)]*)\)/)?.[1] ?? '(sin flags)';
  const out = {};
  out.flagsBefore = await flagsOf();
  const peek = await cmd('FETCH 1 BODY.PEEK[]'); out.flagsAfterPeek = await flagsOf();
  const full = await cmd('FETCH 1 BODY[]'); out.flagsAfterFetch = await flagsOf();
  await cmd('STORE 1 -FLAGS (\\Seen)'); out.flagsAfterUnset = await flagsOf();
  const search = await cmd('SEARCH UNSEEN'); out.searchUnseenAfterUnset = search.split('\n')[0].trim();
  await cmd('LOGOUT'); c.s.end();
  out.peek = peek; return out;
}

const pdf = fs.readFileSync(pdfPath);
const b64 = pdf.toString('base64').replace(/(.{76})/g, '$1\r\n');
const msg = [
  'From: Proveedor Ficticio <remitente@proveedor.test>', `To: ${rcpt}`, 'Subject: Factura de prueba T1',
  `Message-ID: <t1-${Date.now()}@t1.test>`, 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="BND"', '',
  '--BND', 'Content-Type: text/plain; charset=utf-8', '', 'Adjunto factura sintetica.', '',
  '--BND', 'Content-Type: application/pdf; name="factura.pdf"', 'Content-Transfer-Encoding: base64',
  'Content-Disposition: attachment; filename="factura.pdf"', '', b64, '--BND--', ''].join('\r\n');

const t0 = Date.now();
try {
  const ack = await smtp(msg);
  console.log('SMTP entrega:', ack);
  const r = await imap();
  const m = r.peek.match(/Content-Transfer-Encoding: base64\r?\n(?:Content-Disposition:[^\r\n]*\r?\n)?\r?\n([A-Za-z0-9+/=\r\n]+?)\r?\n--BND--/);
  if (!m) throw new Error('adjunto base64 no localizado en el cuerpo IMAP');
  const got = Buffer.from(m[1].replace(/\s+/g, ''), 'base64');
  console.log('SHA-256 original :', sha(pdf), pdf.length, 'bytes');
  console.log('SHA-256 recibido :', sha(got), got.length, 'bytes');
  console.log('flags: antes=%s | tras PEEK=%s | tras FETCH BODY[]=%s | tras -\\Seen=%s | %s',
    r.flagsBefore, r.flagsAfterPeek, r.flagsAfterFetch, r.flagsAfterUnset, r.searchUnseenAfterUnset);
  if (!got.equals(pdf)) throw new Error('el adjunto NO llego intacto');
  console.log(`VERDE en ${Date.now() - t0} ms`);
} catch (e) { console.error('ROJO:', e.message); process.exit(1); }
```
