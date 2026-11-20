# Modelo de amenazas · FlowPilot AI

- **Obligatorio por** constitución §5.6: modelo de amenazas en `docs/` **antes del primer cliente real**.
- **Fecha:** 2026-11-12 · **Autor:** agente `security` (bloque B9).
- **Alcance:** el código de este repo en el estado del MVP orquestado (`docs/plans/001-mvp-orquestado.md`): app Next.js en Vercel, Supabase Zúrich, n8n y worker en Docker en el PC de Vidal, proveedor de IA `simulated`/`local` sin salida de datos (ADR-0009, ADR-0012).
- **No es una revisión independiente.** Lo escribe el mismo asistente que ha implementado los bloques (`AGENTS.md`: `security` no aprueba sus propios cambios). Pendiente S4.
- Aquí no se escribe ningún valor de ningún secreto, ni entero ni en parte.

---

## 1. Activos

| # | Activo | Dónde vive | Por qué importa |
|---|---|---|---|
| A1 | PDF de la factura | Bucket privado `flowpilot-documents`, ruta `<workspace_id>/<document_id>.pdf` (ADR-0007 §3) | Dato de cliente: proveedor, importes, IBAN, a veces personas de contacto |
| A2 | Datos extraídos | `flowpilot.documents.extracted`, `.reviewed`, `.validation`, `.confidence` | IBAN y importes en claro en la base |
| A3 | Secretos de webhook | `flowpilot.sources.secret_ciphertext` (AES-256-GCM) + `secret_key_version` | Quien lo tenga puede inyectar documentos en un espacio ajeno |
| A4 | `FLOWPILOT_SERVICE_TOKEN` | `.env.local` y `docker/.env` | n8n → API: escribe pasos, extracción y validación de cualquier ejecución |
| A5 | `FLOWPILOT_WORKER_TOKEN` | `.env.local` y `docker/.env` | Worker → API: reclama la cola y, desde B9, **dispara la purga** |
| A6 | `N8N_TRIGGER_TOKEN` | `docker/.env` | Worker → n8n: arranca workflows |
| A7 | `SUPABASE_SERVICE_ROLE_KEY` | `.env.local` (dev: clave secreta propia `flowpilot_dev`) | **Salta RLS** en todo el proyecto, incluidos los schemas de las otras apps |
| A8 | `FLOWPILOT_SECRETS_KEY` | `.env.local` + gestor de contraseñas | Descifra todos los secretos de webhook (A3) |
| A9 | `auth.users` | Schema `auth`, **compartido** con `aura_core`, `cuadrante`, `jobpilot`, `omnisciencia`, `opspilot`, `staypilot` | Una cuenta comprometida de otra app puede entrar en FlowPilot |
| A10 | `flowpilot.audit_log` | Supabase, solo inserción (constitución §5.3) | Es la única prueba de quién aprobó qué |
| A11 | `N8N_ENCRYPTION_KEY`, `N8N_DB_PASSWORD` | `docker/.env` + volumen `n8n_data` | Descifran las credenciales guardadas dentro de n8n |

---

## 2. Fronteras de confianza

```
 (B1)                 (B2)                       (B3)
navegador ──► Vercel / Next.js ──► Supabase Zúrich   Internet ──► POST /api/webhooks/[sourceId]
                   │  ▲                                                │
             (B4)  │  │ (B5)                                           └─► mismo proceso Next.js
      worker ──────┘  └────── n8n  ──► (B4) API
       (Docker, PC de Vidal)        (Docker, 127.0.0.1:5678)
                   │
             (B6)  └──► ntfy (opcional, saliente)      (B7) proveedor de IA: hoy local, sin salida
```

| # | Frontera | Quién habla | Cómo se autentica |
|---|---|---|---|
| B1 | Navegador → app | Persona con sesión | Supabase Auth email + contraseña, `@supabase/ssr`; `proxy.ts` refresca y protege `/panel`; cada Server Action vuelve a llamar a `requireUser()` (`lib/auth.ts`) |
| B2 | App → Supabase | Dos clientes distintos | Cliente de usuario (RLS decide) y cliente admin con `service_role` (**salta RLS**, `lib/supabase/admin.ts`) |
| B3 | Internet → webhook | Sistema del cliente | HMAC-SHA256 sobre `"<timestamp>.<cuerpo>"`, ventana de 300 s, rechazo de firma repetida y límite por minuto (`lib/webhook/verify.ts`, `flowpilot.webhook_gate`) |
| B4 | n8n / worker → API | Contenedores | `Authorization: Bearer`, un token por consumidor, comparación en tiempo constante (`lib/server/service-auth.ts`) |
| B5 | Worker → n8n | Worker | `N8N_TRIGGER_TOKEN`; n8n publicado solo en `127.0.0.1:5678` |
| B6 | App → ntfy | App | Ninguna: POST a una URL. Solo ids y códigos (`lib/server/notify.ts`) |
| B7 | App → proveedor de IA | App | Hoy no cruza: `AI_PROVIDER=simulated` y el entorno **no arranca** con `openai` ni `anthropic` (`lib/env.ts`, ADR-0009) |

---

## 3. Amenazas por frontera

Leyenda: **Contenido** = hay una defensa en el repo y una prueba que la respalda. **Parcial** = hay defensa pero con un hueco conocido. **Abierto** = no hay defensa hoy.

### B1 · Navegador → app

| Amenaza | Estado | Qué la contiene |
|---|---|---|
| Ver documentos de otro espacio | Contenido | RLS **activada y forzada** en cada tabla de `flowpilot`; el acceso se decide por pertenencia (`is_member`, `has_role`). 140 tests RLS |
| Aprobar sin permiso, o aprobar con errores sin dejar rastro | Contenido | `review_document` comprueba el rol en la base y exige motivo de 3–200 caracteres por error confirmado; escribe en `audit_log` |
| Falsear el resultado de las reglas desde el cliente | Contenido | Las reglas se recalculan en el servidor y las funciones de revisión son **solo `service_role`** (ADR-0011) |
| Robar el PDF por un enlace compartido | Parcial | Enlace firmado de 5 min; el visor incrustado lo sirve la app con `frame-ancestors 'self'` y `no-store`. Hueco: en esos 5 minutos el enlace vale para quien lo tenga |
| Enumerar cuentas por los mensajes de login | Contenido | Mensajes neutros, decidido así porque `auth.users` es compartido |
| Subir algo que no es un PDF | Contenido | Comprobación de cabecera `%PDF-`, tamaño máximo y nombre de archivo saneado |
| Inyección de fórmulas al abrir el CSV en Excel | Contenido | Celdas que empiezan por `= + - @` se neutralizan (`lib/export/csv.ts`) |

### B2 · App → Supabase

| Amenaza | Estado | Qué la contiene |
|---|---|---|
| Un error de código expone `service_role` al navegador | Contenido | `lib/supabase/admin.ts` y todo `lib/server/**` llevan `import "server-only"` |
| El cliente admin escribe en el espacio equivocado | Contenido | Las funciones reciben el actor y vuelven a comprobar su rol; el espacio se deduce de la ejecución, no del cuerpo de la petición |
| Tocar `public` o el schema de otra app | Contenido | Todas las migraciones solo crean objetos en `flowpilot`; nada de triggers en `auth.users` (constitución §3.1 y §3.4) |
| Alguien con la clave `anon` lee la base por la Data API | **Parcial** | `flowpilot` está expuesto en la Data API (apuntado en `MEMORY.md` → «Abierto»). Lo que protege es solo la RLS. Ver RR-7 |
| Borrar o alterar la auditoría | Contenido | Triggers `before update/delete/truncate` en `audit_log` que fallan con `42501` **incluso para el dueño y para `service_role`**; probado en `tests/rls/retention.test.ts` |

### B3 · Internet → webhook

| Amenaza | Estado | Qué la contiene |
|---|---|---|
| Inyectar un documento sin el secreto | Contenido | Firma HMAC verificada en tiempo constante |
| Reenviar una petición capturada | Contenido | Ventana de 300 s + `webhook_replays` con el hash de la firma |
| Inundar el endpoint | Parcial | `flowpilot.rate_limits`: 60/min por fuente. No hay protección de capa de red hasta que se ponga Vercel Firewall |
| Agotar Storage con PDF enormes | Parcial | `WEBHOOK_MAX_FILE_MB` (10 hoy) y `size_bytes <= 50 MB` en la tabla. Sin cuota por espacio |
| Leer el secreto desde la base | Contenido | Solo se guarda cifrado; `authenticated` no tiene privilegio de `select` sobre la columna `secret_ciphertext` (grants por columna en la 0006) |

### B4 y B5 · n8n y worker

| Amenaza | Estado | Qué la contiene |
|---|---|---|
| n8n usa el token del worker, o al revés | Contenido | Un token por consumidor, rechazo cruzado probado; `lib/env.ts` exige que sean distintos |
| El token aparece en un workflow de n8n | Contenido | Los workflows no llevan secretos (test); las credenciales se importan por `npm run n8n:bootstrap` desde un archivo temporal con permisos 600 que se borra en `finally` |
| n8n expuesto a la red | Contenido | Publicado solo en `127.0.0.1:5678` |
| El contenedor del worker escala privilegios | Contenido | `read_only`, `cap_drop: [ALL]`, `no-new-privileges`, límites de CPU y memoria, imagen sin root y escaneada con Trivy en CI |
| Quien tenga el PC de Vidal lee los tokens | **Abierto** en dev | `docker inspect` los muestra. Ver RR-1 (S1) |
| El worker dispara la purga sin querer | Parcial | La purga es una ruta aparte (`/api/maintenance/purge`), nunca parte del bucle del worker; tiene prueba en seco y límite por pasada. Pero comparte token con el worker: ver RR-11 |

### B6 y B7 · Salidas

| Amenaza | Estado | Qué la contiene |
|---|---|---|
| Un tercero lee los avisos de ntfy | **Parcial** | Solo llevan ids de ejecución y códigos, nunca datos del documento. Si `NTFY_URL` apunta a ntfy.sh, cualquiera con el nombre del tema los lee. Ver RR-2 (S2) |
| El PDF sale de Suiza | No aplica hoy | `AI_PROVIDER=simulated`; con `openai`/`anthropic` la app no arranca. Cuando se active: consentimiento por espacio y DPA. Ver RR-4 (S5) |
| Contenido del documento en los logs | Contenido | Revisados todos los `console.*` de `app/`, `lib/`, `worker/` y `scripts/`: solo ids, códigos, intentos y estados HTTP (T10, T9-B3, T9-B4) |

---

## 4. Qué pasa si se filtra cada secreto

| Secreto | Qué puede hacer quien lo tenga | Primera acción | Procedimiento |
|---|---|---|---|
| `FLOWPILOT_SERVICE_TOKEN` (A4) | Escribir pasos, extracciones y validaciones en cualquier ejecución; marcar fallos | Rotar sin ventana de token anterior | `docs/runbooks/rotar-tokens.md` |
| `FLOWPILOT_WORKER_TOKEN` (A5) | Reclamar la cola, liberar trabajos y **ejecutar la purga por retención** | Rotar sin ventana; revisar `audit_log` buscando `retention.purged` que no toque | `docs/runbooks/rotar-tokens.md` + `docs/runbooks/purga-de-retencion.md` |
| `N8N_TRIGGER_TOKEN` (A6) | Arrancar workflows en n8n (solo desde la red local) | Rotar | `docs/runbooks/rotar-tokens.md` |
| Secreto de un webhook (A3) | Inyectar documentos falsos **en ese espacio** | Rotar el secreto de esa fuente y avisar al cliente; el secreto se muestra una sola vez | `docs/runbooks/rotar-clave-secretos.md` §5 |
| `FLOWPILOT_SECRETS_KEY` (A8) | Descifrar **todos** los secretos de webhook del proyecto | Rotar la clave **y** los secretos de todas las fuentes activas | `docs/runbooks/rotar-clave-secretos.md` |
| `SUPABASE_SERVICE_ROLE_KEY` (A7) | Leer y escribir **todo** el proyecto, incluidos los schemas de las apps de clientes, saltando RLS | Revocar la clave en el Dashboard de Supabase antes que nada: es lo más grave | `docs/runbooks/rotar-service-role.md` |
| `N8N_ENCRYPTION_KEY` (A11) | Descifrar las credenciales guardadas en n8n (con acceso al volumen) | Rotar y volver a importar credenciales con `n8n:bootstrap` | `docs/runbooks/rotar-tokens.md` + ADR-0006 |

Reglas comunes a cualquier filtración: el valor expuesto deja de valer **de inmediato** (no se usa la ventana de token anterior), se anota en `docs/journal/` qué secreto, cuándo y por dónde salió **sin el valor**, y se revisa `audit_log` del periodo.

---

## 5. Riesgos residuales

| # | Riesgo | Probabilidad | Impacto | Decisión |
|---|---|---|---|---|
| RR-1 | Tokens legibles con `docker inspect` en el PC de desarrollo (S1) | Alta en dev | Bajo en dev, alto en producción | Aceptado en dev. Producción con Sealed Secrets y variables de Vercel (constitución §6.4) |
| RR-2 | Avisos de ntfy legibles por terceros si el tema es adivinable (S2) | Media | Bajo (solo ids y códigos) | Mitigación mínima antes de producción: tema largo y aleatorio en `NTFY_URL` (sin verificar cuál se usa hoy: está en `.env.local` de Vidal). ntfy propio con autenticación en B12 |
| RR-3 | Revisión de seguridad independiente (S4) | — | — | **Cerrado** el 2026-11-12 con `docs/qa/2026-11-12-auditoria-mvp.md`; sus hallazgos A-1, M-1, M-3 y M-5 están corregidos |
| RR-4 | Con un proveedor real, el PDF completo sale de Suiza (S5) | No aplica hoy | Alto | ADR-0009: consentimiento por espacio, DPA firmado y aviso en la política de privacidad **antes** de activar `openai`/`anthropic` |
| RR-5 | `audit_log` no se puede purgar a los 12 meses: los triggers de solo inserción lo impiden, y ADR-0005 lo pide | Cierta | Bajo (sin datos de documentos; sí ids de usuario) | **Contradicción abierta**: la resuelve Vidal con un ADR. No se fuerza (ver §6) |
| RR-6 | Un documento que se queda en `revision` o en `fallido` conserva `extracted` sin plazo: ADR-0005 solo fija plazo para lo terminal | Media | Medio | La purga no los toca a propósito. Propuesta: rechazar automáticamente lo que lleve más de N días en revisión, decisión de Vidal |
| RR-7 | `flowpilot` expuesto en la Data API: la RLS es la única barrera ante la clave publicable | Cierta | Alto si una política falla | Aceptado y apuntado en `MEMORY.md`. Lo compensan los tests RLS con pruebas de control, y `force row level security` en todas las tablas |
| RR-8 | `auth.users` compartido: cualquier cuenta del proyecto puede entrar en FlowPilot | Cierta | Bajo (solo ve sus propios espacios) | Aceptado (decisión de Vidal del 2026-10-30). Documentar en los términos del cliente |
| RR-9 | Rotación de `FLOWPILOT_SECRETS_KEY` | — | — | **Cerrado en código**: `FLOWPILOT_SECRETS_KEY_VERSION` + `FLOWPILOT_SECRETS_KEY_PREVIOUS` (anillo de dos claves, `lib/crypto/key-ring.ts`, con pruebas). Procedimiento en el runbook; sin probar con datos reales |
| RR-10 | Si algún día se rota el JWT secret del proyecto en vez de la clave secreta propia, se invalidan a la vez `anon` y `service_role` heredadas y se ven afectadas **todas** las apps del proyecto compartido | Baja | Alto | El runbook de `service_role` lo prohíbe expresamente: se rota la clave secreta propia `flowpilot_dev`, que no tiene parada (se crean y revocan de una en una) |
| RR-11 | La purga compartía token con el worker | — | — | **Cerrado en código**: la purga usa `FLOWPILOT_MAINTENANCE_TOKEN`, distinto de los otros dos (validado en `lib/env.ts`). Hay que configurarlo en Vercel y en el job programado |
| RR-12 | Enlace firmado de Storage válido 5 minutos: reenviable | Baja | Medio | Aceptado; el visor incrustado evita que el enlace salga del navegador en el caso normal |
| RR-13 | Sin cuota de Storage por espacio: un cliente puede llenar el proyecto compartido | Baja | Medio | Apuntado para B8: límite por espacio y alerta de uso |
| RR-14 | Purgar `extracted` a los 90 días hace que la detección de duplicados deje de ver facturas más antiguas | Cierta | Bajo | Consecuencia buscada de la minimización (nDSG). Queda escrito aquí y en el runbook |
| RR-15 | **Sin copias ni restauración** del proyecto Supabase (plan gratuito, auditoría A-2) | Media | Alto (pérdida irrecuperable de datos de clientes) | **Aceptado con datos de prueba (ADR-0014).** Antes del primer cliente real: Supabase Pro o volcado propio, ver `docs/runbooks/restaurar.md` (constitución §6.5) |
| RR-16 | Sin MFA ni protección de contraseñas filtradas en el `auth.users` compartido (auditoría A-3) | Media | Medio | **Abierto, decide Vidal**: se activa en el Dashboard de Supabase Auth y afecta a las demás apps del proyecto |
| RR-17 | Vercel **no tiene región en Suiza** (`zrh1` no existe). Las funciones corren en `fra1` (UE): el PDF de cada factura se procesa fuera de Suiza (auditoría M-6) | Cierta | Alto con datos reales | Aceptado **solo con documentos de prueba** (ADR-0014). Antes de facturas reales: decisión de Vidal (aviso y base legal nDSG para un encargado en la UE, o alojar la aplicación en Suiza, p. ej. el VPS de B12) |
| RR-18 | Hobby es solo uso no comercial (auditoría M-7) | Cierta | Bajo hoy | Aceptado para demo y portfolio (ADR-0014). Pro antes del primer cliente de pago |
| RR-19 | ~~La Edge Function `flowpilot-embed` es el único código fuera de `tsc` y sin Zod~~ (auditoría M-4) | — | — | **Cerrado (2026-11-20):** validación con `zod@4` por `npm:` (Deno) y job `edge-function` en CI con `deno check` sobre `supabase/functions/`, con `deno.json` propio (strict). Entrada sigue acotada a 4000 caracteres y bearer service-role (sin cambios) |
| RR-20 | «Vercel Authentication» (protección de despliegue) estaba activa en Production desde la creación del proyecto: exige sesión de Vercel para cualquier petición, así que **ningún webhook de cliente ni el worker han podido llegar nunca** a `/api/*` en producción, con 401 antes de tocar nuestro código | Cierta hasta su cierre | Alto (parte del producto nunca funcionó en producción) | **Cerrado el 2026-11-20**: desactivada para Production (`ssoProtection.deploymentType = "preview"`), queda solo en Preview. No es una brecha — es la protección correcta de la plataforma aplicada donde no toca: la autenticación real (Supabase Auth, tokens de servicio, secreto por fuente del webhook) ya cubre cada frontera |

---

## 6. Contradicciones entre ADR-0005 y el schema

1. **Auditoría a los 12 meses.** ~~ADR-0005 decía «`audit_log`: 12 meses mínimo · solo inserción; purga por job con rol dedicado». La migración 0004 pone triggers `before delete` y `before truncate` que fallan con `42501` sin mirar quién llama, así que no había rol que pudiera purgar, y la constitución §5.3 dice «`audit_log` solo inserción» sin excepción.~~ **Resuelto por ADR-0013 (2026-11-20): `audit_log` se conserva sin plazo.** La purga de B9 no lo toca y así se queda; ADR-0005 ya refleja «sin plazo».
2. **«Tras `completado` o `rechazado`».** ADR-0005 usa `completado`, que es un estado de **ejecución**, no de documento. En `flowpilot.documents` los estados terminales son `aprobado` y `rechazado`. La purga usa esos dos y mide desde `reviewed_at` (en su defecto `updated_at`).
3. **Leads.** ADR-0005 fija 90 días y anonimización para los leads. No hay tabla de leads: el primer destino es CSV (ADR-0004). Queda pendiente para cuando exista.
4. **Plazo configurable.** ADR-0005 hace el plazo configurable por espacio (30–365 días), y así está en `workspaces.retention_days`, pero fija 12 meses para ejecuciones y auditoría sin opción. La purga respeta `retention_days` para documentos y usa 12 meses fijos para ejecuciones.
5. **Metadatos del documento.** ~~ADR-0005 dice que los campos extraídos «se vacían; quedan metadatos», pero no pone plazo a esos metadatos (nombre del archivo, tamaño, SHA-256, quién lo subió).~~ **Resuelto por ADR-0013 (2026-11-20): se conservan mientras exista el espacio** — el SHA-256 es lo que detecta reenvíos después de la purga de los campos extraídos.
6. **Vectores de embeddings.** ADR-0012 dice que heredan la retención de 90 días y «se borran con su documento». Cuando llegue B11, la purga tendrá que incluirlos: hoy no existen.

---

## 7. Qué revisar antes del primer cliente real

1. Cerrar RR-3 (S4) con la auditoría independiente de Vidal.
2. ~~Decidir las contradicciones 1 y 5 de §6 con el ADR-0013 (propuesto).~~ Cerrado: ADR-0013 aceptado el 2026-11-20 (1a + 2a).
3. Secretos en producción con Sealed Secrets y variables de Vercel (RR-1).
4. DPA y política de privacidad antes de activar un proveedor de IA externo (RR-4).
5. Configurar `FLOWPILOT_MAINTENANCE_TOKEN` (RR-11, ya en código) y cuota de Storage por espacio (RR-13).
6. Programar la purga (`pg_cron`, ver el runbook) y comprobar durante un mes que deja auditoría cada día.
7. ~~Activar «Leaked Password Protection» en Supabase Auth (A-3)~~ **Bloqueado por plan (2026-11-20):** requiere Supabase Pro (en Free el control aparece deshabilitado). Vidal confirma sin pagos — se revisa junto con el resto de la decisión de coste (ADR-0014) cuando haya primer cliente real.

---
© 2026 VIDAL ECOSYSTEM.
