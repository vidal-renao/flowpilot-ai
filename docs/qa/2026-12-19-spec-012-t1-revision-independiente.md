# QA · Spec 012 · T1 · Revisión independiente (rol `qa`, óptica `security`)

- **Fecha:** 2026-12-19 · **Revisada:** `docs/qa/2026-12-19-spec-012-t1-buzon-de-prueba.md` (agente `devops`) · **Revisor:** `qa`, distinto del autor.
- **Método:** reproducción propia en un directorio de trabajo aparte (descargas tratadas como datos no confiables; nada se ejecutó desde dentro de ellas salvo `java -jar` del JAR bajo prueba). No se cambió de rama, no se commiteó, no se editó la spec ni la nota revisada. Puertos propios (SMTP 4025, IMAP 4143, no 3025/3143). Procesos Java parados por PID y comprobado con `ps -p` y `pgrep`.
- **Limitación compartida con el autor:** no hay daemon de Docker en este entorno; la imagen `greenmail/standalone:2.1.18` **no se arrancó**.

## Veredicto: **Aceptada con cambios**

Las afirmaciones numéricas y de comportamiento de la nota se reproducen (hashes, rojo→verde, `\Seen`, RAM, licencia, API en 8080, `auth.disabled`). No hay nada que bloquee T5. Hay un defecto real en el guion del Anexo A (Mayor) que hace que una de las evidencias citadas no pruebe lo que dice, y dos etiquetas más optimistas de lo que la regla «una sola fuente no es Verified» permite. Tres cambios en la nota (abajo) bastan para aceptarla.

## Tabla de comprobaciones

| # | Comprobación | Estado | Evidencia / comando |
|---|---|---|---|
| 1a | SHA-1 y SHA-256 del JAR 2.1.18 = publicados en Central = nota | **Verified** | `curl …/greenmail-standalone-2.1.18.jar{,.sha1,.sha256}` y `sha1sum`/`sha256sum`: `32414ce0…130a` y `8f019f36…1387`, 11 039 468 B; coinciden entre sí y con la nota. Matiz de la nota correcto: hash y JAR salen del mismo origen (integridad, no autenticidad); firma `.asc` **no verificada** por mí tampoco (**Unknown**) |
| 1b | Rojo sin servidor | **Verified** | `node t1.mjs 127.0.0.1 4025 4143 …` → `ROJO: connect ECONNREFUSED 127.0.0.1:4025`, exit 1 |
| 1c | Verde con servidor, PDF pequeño (700 B) | **Verified** | SHA-256 recibido = original `b3620a1f…795f`, exit 0, ≈0,5 s. También por la IP no-loopback del host (`192.0.2.2`) → verde: bind `0.0.0.0` demostrado |
| 1d | Clave incorrecta rechazada | **Verified** | `NO LOGIN failed. Invalid login/password for user id ana`, exit 1 |
| 1e | PDF de ~5 MB | **Verified** (en buzón limpio) | Servidor recién arrancado: SHA-256 `8bf2b80a…43b4` idéntico, 5 000 009 B, 2,0 s. **En buzón con mensajes previos el guion da ROJO falso** (ver D1) |
| 2 | `BODY.PEEK[]` no marca; `BODY[]` marca `\Seen`; `STORE -FLAGS (\Seen)` lo quita | **Verified** | Salida reproducida: `antes= | tras PEEK= | tras FETCH BODY[]=\Seen | tras -\Seen= | * SEARCH 1` (también con 5 MB). Describe GreenMail, no n8n (la nota lo dice bien) |
| 3 | RAM, `-Xmx128m` | **Verified** (proceso JVM) · **Unknown** (contenedor) | `/proc/<pid>/status`: reposo 141–143 MB; pico `VmHWM` 217–234 MB con 5 MB (+3 MB) más 30 entregas pequeñas; 0 `OutOfMemory`/`Exception` en el log. Respalda `mem_limit: 384m` como punto de partida (margen ≈150 MB sobre el pico), no como cifra firme: falta `docker stats` y el pico de 234 MB supera ligeramente los «224 MB» de la nota |
| 4 | Licencia | **Verified** (artefacto) · **Unknown** (LICENSE en GitHub, POM del standalone) | `greenmail-parent-2.1.18.pom`: `<name>Apache 2.0</name>` + URL de Apache. `META-INF/NOTICE` del JAR: ASF (log4j/slf4j) y Jakarta Mail/Angus bajo `EPL-2.0 OR GPL-2.0-only with Classpath-exception-2.0`. El POM del propio `greenmail-standalone` dio 429 y no lo comprobé. La nota incluye «no es asesoramiento legal» |
| 5 | Digest `sha256:11ba29c2…a73a` | **Verified por una sola fuente** (Docker Hub API) | `GET hub.docker.com/v2/repositories/greenmail/standalone/tags/2.1.18` → `sha256:11ba29c211422f2fcceeec22b963fa7cec888a6737a754bfefaf45ea5098a73a`, `tag_last_pushed` 2026-12-13; amd64 `49de0f82…`, arm64 `94d4893b…`. Registro `registry-1.docker.io` con token válido: **HTTP 429** (`ratelimit-remaining: 0;w=3600`). Mi lectura repite la misma fuente, **no es un segundo origen**. Sin contraste independiente |
| 6a | API HTTP en `0.0.0.0:8080` aun sin pedirla | **Verified** | Log: `Starting GreenMail API server at http://0.0.0.0:8080/`; `curl 127.0.0.1:8080/api/user` → `[{"login":"ana","email":"ana@t1.test"}]`, `/api/configuration` → 200, sin credenciales |
| 6b | `auth.disabled` por defecto en el Dockerfile | **Verified** (texto) | `raw.githubusercontent.com/greenmail-mail-test/greenmail/{master,release-2.1.18}/greenmail-docker/standalone/Dockerfile`: idénticos entre sí, con `ENV GREENMAIL_OPTS="… -Dgreenmail.auth.disabled"`. `run_greenmail.sh` también idéntico, con `exec java $JAVA_OPTS $GREENMAIL_OPTS $GREENMAIL_ADDITIONAL_OPTS …` |
| 6c | Efecto de `auth.disabled` | **Verified** | JAR con `-Dgreenmail.auth.disabled`: login de `ana` con clave `CLAVE-CUALQUIERA` → VERDE; sin el flag → rechazado |
| 6d | Que la **imagen publicada** traiga ese `ENV` | **Unknown** | La etiqueta `release-2.1.18` existe y coincide con `master` (la nota la dejó Unknown y era alcanzable); pero un Dockerfile no prueba el contenido de la imagen: falta `docker image inspect` (T5) |
| 6e | Publicar solo `127.0.0.1:3025/3143` | Recomendación **sensata**, no es un hecho medido | Coherente con 6a; el alcance real desde n8n es **Unknown** |
| 7a | Etiquetas Verified/Unknown de la nota | **Mayormente honestas** | «Imagen no arrancada, sin Docker», «alcance desde n8n Unknown» y «RAM de contenedor Pending» son correctos y bien visibles. Excepciones: D2 y D3 |
| 7b | «Solo una nota nueva» | **Verified** | `git status --short` → solo `?? docs/qa/2026-12-19-spec-012-t1-buzon-de-prueba.md` (más esta revisión, que es nueva); `git diff --stat` vacío |
| 7c | Secretos y datos personales | **Verified** | La clave `pwd-test-t1`, el usuario `ana`, `t1.test` y `192.0.2.2` (rango de documentación RFC 5737) son sintéticos. Aparecen solo en la nota; sin tokens, sin correos reales |

## Discrepancias

| ID | Severidad | Hallazgo | Cambio concreto |
|---|---|---|---|
| D1 | **Mayor** | El guion del Anexo A hace siempre `FETCH 1` / `SEARCH`. Con un buzón que ya contiene mensajes compara contra el **primero**, no contra el recién entregado. Reproducido: segunda entrega (PDF 3 MB) tras una de 5 MB → `ROJO: el adjunto NO llego intacto` con SHA recibido = el del primer mensaje. Corolario: la afirmación «tres entregas seguidas, SHA-256 idéntico las tres veces» (§2) **no prueba tres entregas**: con el mismo fichero cada pasada comparaba el mensaje 1, así que habría dado verde aunque las entregas 2 y 3 fallaran. La entrega SMTP también ocurre antes del `LOGIN`, de modo que la prueba de clave incorrecta deja un correo huérfano | En el Anexo A, localizar el mensaje por su `Message-ID` único (`SEARCH HEADER Message-ID <…>`, usar el UID devuelto) en lugar de `1`; hacer `LOGIN` antes de entregar (o arrancar GreenMail limpio por caso). Reformular la frase de §2 a «una entrega por arranque limpio» o rehacerla con el guion corregido. T8 reutilizará este guion: debe heredar la corrección |
| D2 | Menor | El digest figura como «Verified» (§1 fila 6) con una sola fuente (Docker Hub API); el propio §8 lo dice, pero la tabla resumen y el criterio de hecho de T1 lo cuentan como Verified | Cambiar la fila a «Una fuente (Docker Hub API); contraste con el registro Pending» y no fijar `@sha256:` en T5 hasta tener `docker buildx imagetools inspect` o `skopeo inspect` (el registro dio 429 también a este revisor) |
| D3 | Menor | §4 punto 5 deja «Unknown» que el `Dockerfile` de `master` coincida con la etiqueta `2.1.18`, pero `…/release-2.1.18/greenmail-docker/standalone/Dockerfile` es alcanzable y es idéntico (comprobado con `diff`) | Actualizar a «Dockerfile de `release-2.1.18` idéntico al de `master` (Verified); contenido de la imagen publicada, Unknown hasta `docker image inspect`» |
| D4 | Menor | §7: «sin copyleft sobre FlowPilot» y «sin obligación operativa» son conclusiones jurídicas aunque haya aviso de no asesoramiento; las dependencias EPL-2.0/GPL-CE sí figuran. El POM de `greenmail-standalone` y el `LICENSE` de GitHub no se contrastaron | Sustituir por «licencia declarada Apache-2.0 en el POM padre; NOTICE del JAR lista componentes EPL-2.0/GPL-2.0-CE; evaluación jurídica no hecha» |
| D5 | Menor | RAM: pico medido en esta revisión 217–234 MB frente a «155–224 MB» de la nota; el reposo (141–143 MB) coincide. Conclusión no cambia | Anotar el rango 217–234 MB para 5 MB y mantener «384m a confirmar con `docker stats`» |
| D6 | Menor | §4 punto 1: «No se probó si se puede desactivar» el API de 8080. Esta revisión tampoco; solo se confirmó que responde sin credenciales (incluso con usuarios definidos y sin `auth.disabled`) | Dejar T5 con la regla «no publicar 8080» y abrir como Unknown para T5/T8 si hay opción de apagarlo |

## Qué no cambia

El diseño propuesto para T5 (§10) es coherente con la evidencia: sobrescribir `GREENMAIL_OPTS` sin `auth.disabled`, publicar solo 3025/3143 en `127.0.0.1`, no publicar 8080, `mem_limit` inicial 384m con `-Xmx128m`. Todo lo que depende de Docker (imagen, `env`, alcance desde n8n por nombre de servicio, `docker stats`, digest contra registro) sigue **Unknown/Pending** y debe cerrarse en T5/T8.

---
© 2026 VIDAL ECOSYSTEM.
