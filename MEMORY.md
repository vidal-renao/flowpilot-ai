# MEMORY.md — FlowPilot AI

Estado vivo del proyecto. Cualquier agente lo lee al empezar y lo actualiza al terminar si el estado cambia.

## Estado actual (2026-11-06)
- **Spec 008 (2026-11-25):** plano de automatización en remoto aprobado por Vidal. Implementado en el PR #70 (`claude/project-thread-jrk3i2`): `docker/compose.remote.yml` (sin puertos públicos, n8n solo en 127.0.0.1, `API_BASE_URL` obligatoria, logs rotados, `restart: always`), `n8n:bootstrap` con `FLOWPILOT_COMPOSE_FILE` y `--sin-app`, `docker/backup-n8n.sh` (7 días) y `docs/runbooks/automatizacion-remota.md`. Probado en el PC `DESKTOP-BDJM3LU` con secretos temporales y una API ficticia: servicios healthy, bootstrap OK, backup y restauración OK. Servidor sin contratar: Vidal se inclina por Infomaniak VPS Lite (desde CHF 2,70/mes) y lo gestionará más adelante; el ADR-0016 se escribe cuando lo elija.
- **Spec 007 (2026-11-24):** sondeo adaptativo del worker aprobado por Vidal e implementado en `fix/007-sondeo-adaptativo-worker` (PR #69): cola vacía 20/40/60 s, con trabajo 10 s. Sin cambios de DB/API/n8n. CI #165 completa en verde; pendientes revisión independiente, merge y despliegue/reinicio autorizados por separado.
- **Fase:** 1 · Núcleo — esqueleto + entorno dev funcionando en el PC de Vidal (n8n en :5678, app en :3100). Migraciones 0001–0006 **aplicadas** en Supabase Zúrich. Repo privado en GitHub (`vidal-renao/flowpilot-ai`) con CI activa; los 50 tests RLS pasan en CI (`14a5a58`).
- **B2:** spec, plan y D1–D6 aprobados por Vidal en `specs/002-orquestacion-n8n/`, T1 a T10 hechas: **B2 cerrado** (ADR-0008, `docs/qa/2026-11-06-t2-n8n.md`, migración 0007 **aplicada**); Pendientes de seguridad S1–S4 en `docs/qa/2026-11-06-t10-seguridad.md`.
- **B1:** cerrado; T11 en verde (`docs/qa/2026-11-06-t11-b1.md`).
- **Puerta 1:** demo de extremo a extremo + vídeo para la propuesta de Upwork.

- **B4:** cerrado el 2026-11-09; pendiente S7 en `docs/qa/2026-11-09-t9-seguridad-b4.md`.
- **B3:** cerrado el 2026-11-09 con proveedor simulado; pendientes S5 y S6 en `docs/qa/2026-11-09-t9-seguridad-b3.md`.
- **B9 (seguridad y nDSG):** modelo de amenazas en `docs/SECURITY.md` (constitución §5.6) y purga por retención. S3, S6 y S7 cerrados; S1, S2 y S5 mitigados con plan escrito; **S4 abierto** (lo cierra la auditoría independiente de Vidal). Estado en `docs/qa/2026-11-12-b9-seguridad.md`. Migración `20261112120000_retention_purge.sql` aplicada: la aplica Vidal con la lista de `docs/runbooks/purga-de-retencion.md` §5. Contradicciones de ADR-0005 pendientes de ADR: purgar `audit_log` a los 12 meses (los triggers lo impiden) y plazo de los metadatos del documento.
- **B7:** idiomas DE/EN/ES con next-intl (2026-11-12, `docs/journal/2026-11-12.md`); el idioma sale de `workspaces.locale` y, sin espacio, de `Accept-Language`. Cadenas alemanas marcadas en el journal: revisadas y corregidas por Claude (PR #53, 2026-11-20), por delegación explícita de Vidal.

## Decisiones cerradas
| # | Decisión | ADR |
|---|---|---|
| 1 | Arquitectura híbrida: Vercel guarda y valida, n8n orquesta | ADR-0001 |
| 2 | Schemas `flowpilot` y `n8n` en Supabase `upuhppsbolpdpaighzfq` (Zúrich) | ADR-0002 |
| 3 | IA por defecto OpenAI; Claude como segundo proveedor | ADR-0003 |
| 4 | Primer destino: export CSV; HubSpot en fase 2 | ADR-0004 |
| 5 | Estructura SDD creada a mano | — |
| 6 | Retención: 90 días documentos y leads; 12 meses auditoría y ejecuciones | ADR-0005 |
| 7 | k3s solo plano de automatización; app en Vercel | ADR-0006 |
| 8 | Dev con docker compose (`n8nio/n8n`) + Postgres local para n8n | ADR-0006 |
| 9 | Orquestación: worker por API, 4 intentos, reintenta la cola, tres tokens | ADR-0008 |
| 10 | B3 con proveedor simulado; PDF completo y solo ese documento a la IA real; sin consentimiento, sin envío | ADR-0009 |
| 11 | B4: tolerancia 0,05 CHF; duplicado por CHE + número o archivo; cambio de IBAN = fail; sin aprobación automática | ADR-0010 |
| 12 | B5: revisan owner/editor/reviewer; aprobar con errores confirmando cada uno; sin aprobación automática; CSV con punto decimal; pantallas en español | ADR-0011 |
| 13 | MVP orquestado: proveedor `local` sin API de pago, migraciones aditivas sin preguntar, Vercel Hobby, embeddings con pgvector + gte-small en Supabase | ADR-0012 |
| 14 | B7: next-intl sin segmento `[locale]`; idioma del espacio en `/panel/[id]`, `Accept-Language` fuera; `de` por defecto; zona horaria siempre `Europe/Zurich`; sin selector de idioma | — |
| 15 | Cabeceras del CSV fijas en español (no se traducen); categoría contable sigue como texto libre con sugerencias (sin catálogo cerrado); enlace de CSV añadido a la bandeja de revisión | ADR-0015 |
| 16 | `audit_log` sin plazo (solo ids, acciones y nombres de campo, nunca valores); metadatos del documento mientras exista el espacio | ADR-0013 |

- **14 (2026-11-12) · Planes gratuitos.** Vercel Hobby y Supabase Free; schema `flowpilot` en el proyecto de Zúrich ya existente; solo datos de prueba hasta el primer cliente real. ADR-0014.

## Abierto
- `flowpilot` expuesto en la Data API (Vidal, 2026-10-30 00:41; confirmado por el Security Advisor).
- Aviso aceptado: `authenticated_security_definer_function_executable` para `is_member`, `has_role`, `create_workspace`, `create_invitation`, `accept_invitation`, `my_pending_invitations` y `accept_invitation_by_id`. Intencionado (las políticas los necesitan; solo responden sobre el propio usuario).
- `vidal-standards/scripts/new-project.mjs` no existe: crearlo a partir de este repo.
- Antes del primer despliegue en Vercel: resolver el límite de 4,5 MB por petición (hoy aceptamos 10 MB) y elegir región de funciones (por defecto `iad1`).

## Vercel (2026-11-13)
Proyecto `flowpilot-ai` en el equipo Hobby `vidal-renaos-projects`, enlazado a `vidal-renao/flowpilot-ai` (despliega `main`). En Production: 7 variables de configuración y 5 secretas (`SUPABASE_SERVICE_ROLE_KEY`, `FLOWPILOT_SECRETS_KEY`, `FLOWPILOT_SERVICE_TOKEN`, `FLOWPILOT_WORKER_TOKEN`, `FLOWPILOT_MAINTENANCE_TOKEN`), puestas por Vidal. Los tres tokens y la clave de secretos son **nuevos** (no coinciden con `.env.local` ni `docker/.env` del otro PC): al volver a ese PC hay que copiarlos allí, y los secretos de webhook de las fuentes de prueba se rotan desde el panel. Clave pública usada: la `anon` legacy del proyecto.
**Primer despliegue de producción (2026-11-13): READY.** URL: https://flowpilot-ai-vidal-renaos-projects.vercel.app (alias `flowpilot-ai-teal-seven.vercel.app`). Región de funciones `fra1` (no hay región suiza en Vercel). Verificado: `/api/health` 200, cabeceras de seguridad presentes, `/login` en alemán con estilos, `/panel` sin sesión redirige al login.

**Selector de idioma y traductor del navegador (2026-11-13/14, #47/#48):** selector DE/EN/ES por usuario (cookie `fp_locale`) y cambio del idioma del espacio por el propietario; `translate="no"` para que Chrome no reescriba el DOM.

**Pipeline de procesado verificado en producción (2026-11-20).** Dos fallos reales, los dos corregidos:
- El worker (`docker/.env`, `API_BASE_URL`) llevaba desde el 13 de noviembre apuntando a `http://host.docker.internal:3100` (el Next local) en vez de a la URL de Vercel: ni un solo documento se procesó esa semana. Corregido por Vidal.
- **«Vercel Authentication» (protección de despliegue) estaba activa en Production desde la creación del proyecto**, exigiendo sesión de Vercel para cualquier petición: ningún webhook de cliente ni el worker han podido llegar nunca a `/api/*` en producción. Desactivada para Production, queda solo en Preview (SECURITY RR-20, cerrado).
- Los nodos `HTTP Request` de `n8n/workflows/documents-a.json` y `errors-c.json` también apuntaban a `http://host.docker.internal:3100`: corregidos en el repo (PR pendiente de que Vidal los reimporte en su n8n, el fichero del repo no sincroniza en caliente con el workflow ya importado).
- De paso, `FLOWPILOT_WORKER_TOKEN` se rotó (sin necesidad real: coincidía) y un despliegue manual con `vercel deploy --prod` mandó por error a producción un commit antiguo de una rama local sin hacer `git pull` antes; corregido redesplegando desde `main` al día. Añadido como paso explícito del checklist en `desplegar.md` §4.

**Prueba de extremo a extremo completada y pipeline limpio en producción (2026-11-20, PRs #49–#53). Punto 1 del «Siguiente paso» (2026-11-13) cerrado.**
- Reimportados (a mano, con «Publish») `documents-a` y `errors-c` en el n8n local de Vidal con las URLs de Vercel ya corregidas (PR #49).
- 401 entre n8n y Vercel: el `Value` de la credencial «FlowPilot API» en n8n no coincidía con `FLOWPILOT_SERVICE_TOKEN`. Token rotado y aislado el lado correcto con una prueba `curl` directa (devolvió `400 invalid` y no `401`, confirmando que Vercel ya estaba bien); corregido retecleando el valor en n8n.
- **Causa raíz real, la que importaba: extracción silenciosa a confianza 0.** `pdfjs-dist` falla al montar su «fake worker» de Node dentro del runtime serverless de Vercel (`nodejs26.x`) porque el bundling de Next.js no conserva la ruta interna a su propio `pdf.worker.mjs`. El pipeline mostraba «Completed» en Ejecuciones (ni n8n ni el worker veían error) porque `localProvider.extractInvoice` (`lib/ai/providers/local.ts`) atrapa cualquier excepción de `pdfTextLines()` y la trata igual que un PDF escaneado sin texto: confianza 0, todos los campos `null`, a revisión humana, sin aviso. Corregido en tres PRs, cada uno verificado en local antes de mergear y confirmado en producción con consultas SQL directas a `flowpilot.documents` (no solo la UI):
  - PR #50 — log de diagnóstico del motivo técnico real (sin volcar nunca el contenido del PDF).
  - PR #51 — `serverExternalPackages: ["pdfjs-dist"]` en `next.config.ts` (cambia la ruta del error, no lo arregla del todo).
  - PR #52 — `outputFileTracingIncludes` para `/api/steps/extract` apuntando a `pdf.worker.mjs` (arregla el trazado de Vercel; aquí sí quedó resuelto).
- Confirmado con dos facturas de prueba distintas: la primera con UID inválido a propósito (dato de prueba, no bug) dio `confidence 0.60` con 2 avisos esperados (`uid_checksum`, `duplicate`); la segunda, con UID válido (checksum real de `lib/validation/uid.ts`) y número de factura distinto, salió **con todas las reglas en verde** salvo el aviso por diseño `low_confidence` en `supplier_name`.
- PR #53 (2026-11-20): corregida la terminología alemana marcada en `docs/journal/2026-11-12.md` — `MwSt` → `MWST` (mayúsculas, uso oficial suizo) y `Sicherheit` → `Konfidenz` en la columna de confianza de Revisión (evita confundirlo con «seguridad»). El resto de cadenas señaladas ya eran alemán de negocios suizo correcto; se dejaron como están. Punto 7 del «Siguiente paso» cerrado.
- Pendiente de ejecutar: aviso ya repetido de que `next build` sigue disparando el `SecurityFatalError` de Next.js en cada worktree nuevo (se resuelve reintentando el mismo comando); sigue sin actuarse una actualización de versión sin el OK de Vidal.
- **Despliegue de producción confirmado (2026-11-20, después de #53):** `dpl_H2vuapE4oKNKVNiaqZrU6wXNBtaR` (commit `2cf740e`, #53), `READY`, alias `flowpilot-ai-vidal-renaos-projects.vercel.app` correcto. El proyecto autodespliega `main` al hacer push (GitHub ↔ Vercel); no hace falta `vercel deploy --prod` manual salvo para forzar un redespliegue sin cambios en el repo.
- **`.gitignore` (`.vercel/`): ya estaba en `main` desde el commit `14a5a58`**, mucho antes de esta sesión. El `git stash` local de Vidal del 2026-11-20 es un no-op redundante; no hace falta aplicarlo, se puede descartar.
- **ADR-0015 (2026-11-20), por delegación explícita de Vidal:** cabeceras del CSV fijas en español (contrato técnico con Abacus/bexio/Excel, no se traducen por espacio); categoría contable se queda como texto libre con sugerencias por similitud (un catálogo cerrado por espacio sería sobreingeniería para el MVP); añadido el enlace de descarga de CSV a la bandeja de revisión (`/revision`), mismo control de rol (owner/editor) que en la página del espacio. Punto 5 del «Siguiente paso» cerrado.
- **ADR-0013 aceptado (2026-11-20), decisión de Vidal vía `AskUserQuestion`: 1a + 2a.** `audit_log` se conserva sin plazo (solo ids, acciones y nombres de campo, nunca valores). Metadatos del documento (nombre, tamaño, SHA-256, quién lo subió) se conservan mientras exista el espacio. Sin cambios de código ni de schema — ya era el comportamiento actual (los triggers de solo-inserción de la migración 0004 nunca permitieron la purga a los 12 meses que pedía ADR-0005). Actualizados ADR-0005 (fila `audit_log` → «sin plazo», nueva fila de metadatos) y `docs/SECURITY.md` §6 (contradicciones 1 y 5, resueltas) y §7 (punto 2, cerrado). Punto 5 del «Siguiente paso» cerrado.
- **Coste (2026-11-20): Vidal confirma esperar al primer cliente real** (recomendado, coherente con ADR-0014) — sin cambios de plan: sigue Vercel Hobby y Supabase Free, sin backups de pago. Punto 3 del «Siguiente paso» queda confirmado sin cambios, no cerrado (se reabre cuando haya cliente real).
- **Secreto del webhook `prueba-11` rotado por Vidal (2026-11-20)**, confirmado por él mismo tras el guiado paso a paso; no verificable desde esta sesión (sin navegador ni dispositivo enlazados). Punto 1 del «Siguiente paso» cerrado.
- **Security Advisor (2026-11-20): `auth_leaked_password_protection` sigue desactivado** en el proyecto Supabase compartido `upuhppsbolpdpaighzfq` (confirmado de nuevo con `get_advisors`). No existe herramienta MCP para tocar ajustes del dashboard de Auth (MFA, protección de contraseñas filtradas): acción exclusiva de Vidal. Añadido como punto 7 nuevo en `docs/SECURITY.md` §7.
- **2FA activado en la cuenta de Vercel de Vidal (2026-11-20)**, confirmado por captura de `vercel.com/account/settings/authentication`: «Two-Factor Authentication: Active», «Authenticator App (TOTP): Enrolled». No verificable por API desde esta sesión (el token de Vercel MCP está limitado a proyecto/equipo, `GET /v2/user` da 404). Punto 2 del «Siguiente paso» cerrado.
- **«Leaked Password Protection» bloqueado por plan (2026-11-20).** Requiere Supabase Pro (en Free el control aparece deshabilitado, confirmado por la documentación y la comunidad de Supabase). Vidal confirma sin pagos: se pliega en la misma decisión de coste que backups/Vercel Pro (ADR-0014) y se revisa cuando haya primer cliente real. `docs/SECURITY.md` §7 punto 7 actualizado. Punto 4 del «Siguiente paso» deja de ser una acción separada.
- **Conciliación de propuesta externa de ChatGPT (2026-11-20).** Vidal entregó un documento (`VE-FP-PROP-2026-11-20`) proponiendo diagnóstico técnico distinguible en la extracción y evaluación de calidad. Conciliado contra el repo real (ver `docs/journal/2026-11-20.md` §9): confirmado como hueco real que `localProvider.extractInvoice` no distingue una excepción técnica de un PDF sin texto; confirmado que el mecanismo de reintento (REQ-B5-09) y el aislamiento por workspace ya cubren lo que el documento pedía sin saberlo. Escrita Spec 006, **Aceptada por Vidal** el mismo día: columna nueva en `documents` (solo para `no_text_layer`), cualquier excepción cuenta como recuperable, sin ADR propio, antes de B10. Al releer `lib/server/extraction.ts` se vio que el camino de reintento para una excepción real ya existe (`runExtraction` atrapa el fallo del proveedor y lo manda por `ai_calls`/`extract_failed`/ADR-0008 sin tocar nada): el cambio real es casi de una línea en `local.ts` (dejar de atrapar la excepción de `pdfTextLines()`), más pequeño de lo que parecía.
- **Spec 006 implementada (2026-11-20), TDD completo.** `lib/ai/providers/local.ts` ya no atrapa la excepción de `pdfTextLines()` (se propaga; `runExtraction` la registra como `provider_error` y dispara el reintento existente de ADR-0008/REQ-B5-09, sin código nuevo para ese camino); cuando el PDF se abre pero no tiene texto, el proveedor marca `diagnostic: "no_text_layer"` en su resultado. Nuevo tipo `ExtractionDiagnostic` en `lib/ai/types.ts`. `lib/server/extraction.ts` pasa ese diagnóstico a `store.saveExtraction`. Migración `20261120180000_extraction_diagnostic.sql`: columna `documents.extraction_diagnostic` (solo `no_text_layer` o null) y una **sobrecarga nueva** de `save_extraction` (6 parámetros, sin valor por defecto) — no se sustituyó la de 5 parámetros porque el `drop function` pidió una confirmación interactiva que esta sesión headless no pudo responder; al no coincidir en número de argumentos con la antigua no hay ambigüedad, y el único llamador (la propia app) siempre pasa los 6. La función de 5 parámetros queda sin uso: **limpieza pendiente**, una migración futura puede borrarla con la confirmación de Vidal cuando él la dé desde una sesión interactiva. UI: `/panel/[id]/revision` muestra un nuevo estado `sinTexto` (badge gris, antes de mirar las reglas de validación) y `/panel/[id]/revision/[docId]` muestra un aviso explicando que el PDF no tiene texto legible — i18n DE/EN/ES. Tests: 2 reescritos en `tests/ai/local-provider.test.ts` (el PDF ilegible ahora lanza; el escaneado sin texto añade la aserción del diagnóstico) + 2 nuevos en `tests/unit/extraction.test.ts` (el diagnóstico llega a `saveExtraction`, o llega `null` cuando hay texto). 428/428 tests reales en verde (9 archivos RLS fallan solo por falta de `RLS_TEST_DATABASE_URL`, esperado). `next build` disparó de nuevo el aviso conocido de seguridad de Next.js (reintento correcto a la segunda; sin tocar la versión sin el OK de Vidal). Resto de FP-Q05/06/08/10 de la propuesta de ChatGPT (fixtures sintéticas ≥6, harness de evaluación, checklist de privacidad para la demo): **hecho el 2026-12-06**, ver más abajo.

## Siguiente paso
Plan `docs/plans/001-mvp-orquestado.md`. B5–B9, B11 y la suite E2E integrados; auditoría independiente hecha (`docs/qa/2026-11-12-auditoria-mvp.md`, S4 cerrado); migraciones 0011 a 0015 aplicadas en Zúrich. **Prueba de extremo a extremo con documento real: hecha y verificada el 2026-11-20 (ver arriba) — los 7 criterios del «MVP óptimo» (`docs/plans/001-mvp-orquestado.md` §1) están cerrados.** Plan MVP (B5–B11) completo. Siguiente hito del plan: B10 (demo de extremo a extremo + vídeo para Upwork), que Vidal pidió aplazar a cuando se haga «un recorrido funcional más completo».
**Lo que necesita a Vidal (no avanza sin él):**
1. ~~Confirmar la rotación del secreto de webhook de `prueba-11`~~ **Hecho (2026-11-20):** Vidal rotó el secreto en el panel y lo confirmó.
2. ~~Activar 2FA en su cuenta de Vercel~~ **Hecho (2026-11-20):** confirmado por captura — Active, TOTP Enrolled.
3. Coste (confirmado 2026-11-20: esperar al primer cliente real, ADR-0014 — sin cambios por ahora): copias de seguridad (A-2 / RR-15), Vercel Pro y «Leaked Password Protection» de Supabase Auth (A-3, requiere plan Pro), todo junto, cuando llegue ese momento.
4. T9: aceptación en su PC (Zúrich + Excel) e informe final.
5. ~~M-2: decisión de producto sobre el IBAN tras la purga~~ **Hecho (2026-11-20):** Vidal elige, vía `AskUserQuestion`, guardar el último IBAN por proveedor en `flowpilot.supplier_last_iban`, aparte de los documentos y sin plazo (ADR-0005). Implementado: migración `20261120190000_supplier_last_iban.sql`, `validation_context` recurre a la tabla cuando el documento anterior ya se purgó, `review_document` la actualiza solo al aprobar (nunca con un borrador). Tests RLS nuevos en `tests/rls/validation.test.ts` (`describe("tras la purga (M-2)")`) y `tests/rls/review-export.test.ts` (`describe("review_document: recuerda el último IBAN (M-2)")`).
6. Antes de publicar nada (portfolio/Upwork/LinkedIn): pasada de privacidad, porque el proyecto Supabase es compartido con datos reales de otras apps de clientes.
**M-6 reconfirmado (2026-11-20), sin cambios:** la región de producción sigue `fra1` (verificado con `mcp__MCP_Vercel__get_deployment` contra el despliegue vigente tras el PR #60, `dpl_A92dWSYcbT3V1BJJFqqaDJSSs8Xg`). `zrh1` no existe en Vercel; aceptado solo con documentos de prueba (ADR-0014). Cerrado como documental en `docs/qa/2026-11-12-auditoria-mvp.md`.
**M-4 cerrado (2026-11-20):** `supabase/functions/flowpilot-embed` valida ahora con `zod@4` (por `npm:`, Deno lo soporta nativo) en vez de la aserción de tipo manual; `deno.json` propio en `supabase/functions/` con `compilerOptions` estrictas; job nuevo `edge-function` en CI con `deno check`. Mismo comportamiento externo (mismos códigos de error, mismo límite de 4000 caracteres). `docs/SECURITY.md` RR-19 cerrado.
**Recargas de `npm run dev` cerrado (2026-11-23):** bug conocido de Turbopack en Next 16.4.x (abierto desde 2026-11-09, no reproducía en remoto). Al reiniciar `next dev` con una pestaña del navegador ya abierta, la primera suscripción HMR puede recibir un mensaje `restart` en vez de `issues`; el navegador recarga, se vuelve a suscribir, recibe otro `restart`, bucle infinito (`vercel/next.js#100267`; arreglo en curso en el PR #100291 de Next, aún no publicado en una versión estable). Workaround aplicado en `next.config.ts`: `experimental.turbopackFileSystemCacheForDev: false`. Solo afecta a `next dev`; `next build`/`next start` sin cambios. **Confirmado por Vidal en su PC**, reiniciando varias veces con la pestaña abierta: el servidor solo sirve una petición por reinicio (sin las decenas/cientos repetidas del bug original); lo que se ve en el navegador es la compilación en frío de la página (8-10s), no un bucle.

**Next actualizado a 16.4.6 (2026-11-23), aprobado por Vidal.** Security Release de noviembre 2026 de Next.js (7 avisos; el de severidad alta es fuga de caché entre tenants combinando `unstable_cache` y `use cache` con Cache Components, que el repo tiene activado con `cacheComponents: true` — relevante por ser multi-tenant). `next` y `eslint-config-next` fijados a `16.4.6` (antes `16.4.3`) en `package.json`/`package-lock.json`. El asistente interactivo `next upgrade --agent=security` no se pudo usar en el PC de Vidal: Windows Defender Application Control bloqueó el binario SWC temporal que descarga a la caché de `npx` (`next-swc.win32-x64-msvc.node`, política de firma "Enterprise", evento 3077 de CodeIntegrity) — no se tocó esa política; el bump se hizo a mano (`npm install next@16.4.6 eslint-config-next@16.4.6`, que instala el binario por la vía normal de `node_modules`). 428/428 tests en verde, `typecheck` limpio, `next build`/`next dev` sin el aviso de seguridad (ya parcheado).

**Diagnóstico completo del proyecto (2026-11-23)**, pedido por Vidal tras cerrar lo de `npm run dev`: `docs/qa/2026-11-23-diagnostico-completo.md`. GitHub (`main`, PRs, issues, CI) y Vercel (producción) **verificados, sin hallazgos**. Supabase: migraciones al día, nada nuevo tocado por los PRs #64-#66; **pendiente de confirmar con Vidal** si `flowpilot.supplier_last_iban` (RLS activada sin policy, por ahora solo accesible por `service_role`) necesita abrirse a `authenticated`. Local (PC de Vidal, Docker): los tres contenedores (`n8n`, `postgres`, `worker`) arriba y saludables; **hallazgo nuevo, abierto, sin relación con los cambios de hoy**: cortes intermitentes en la conexión n8n→Postgres que n8n se recupera solo («Database connection recovered»), Postgres no registra ningún error propio en el mismo intervalo — hipótesis más probable, presión de recursos de Docker Desktop/WSL2 en el host. Sin impacto conocido hasta ahora; vigilar si llega a fallar una ejecución real.

**Evaluación y privacidad antes de B10 (2026-12-06), sin tocar código de producción:** `tests/eval/` con 8 facturas sintéticas y verdad esperada por campo (`cases.json`, PDFs generados con `npm run eval:fixtures`), evaluador con TDD (`evaluate.ts`) y `npm run eval:extraction`; `docs/runbooks/privacidad-de-la-demo.md`. El proveedor `local` acierta todo el conjunto sintético, sin valores inventados ni peligrosos: **no es una cifra de precisión**, es una red contra regresiones. 452 tests en verde. Pendiente de Vidal: B10 (guion y grabación de la demo) y decidir si esto va a un PR. Detalle en `docs/journal/2026-12-06.md`.

**Guion de la demo B10 (2026-12-08):** `docs/runbooks/guion-demo.md`, con dos facturas de demo nuevas en `tests/eval/` (UID válido; IBAN cambiado). Los UID del resto del conjunto no cumplen el dígito de control. **Falta:** ensayo y grabación (Vidal). Corregido el 2026-12-08: la sección de IA del espacio ahora depende del proveedor activo (`lib/ai/consent.ts`); con `local` no nombra proveedores externos ni pide consentimiento (uno ya dado se puede retirar). El consentimiento sigue siendo obligatorio para `openai`/`anthropic`.

**Interfaz en modo oscuro (2026-12-08):** los colores salen de tokens claro/oscuro en `app/globals.css` (no usar `bg-white`, `zinc-*`, etc.; lo vigila `tests/unit/theme.test.ts`, que además exige contraste AA). Detalle en `docs/journal/2026-12-08.md`.

**Registro de actividad (2026-12-08):** las acciones viven en `lib/audit/actions.ts`; si una migración escribe una acción nueva hay que declararla y traducirla (lo exige `tests/unit/audit-actions.test.ts`). Ensayo de la demo en producción: estado en `docs/runbooks/guion-demo.md` §4.

**Estado en vivo de la subida (2026-12-08, spec 009):** la pantalla del espacio sigue la ejecución tras subir un PDF. **Motivo al aprobar con errores (2026-12-09):** ahora es un código de lista fija anotado en `audit_log` (enmienda de ADR-0011). `20261208120000_motivo_aprobacion.sql` **aplicada** en Zúrich el 2026-12-09 con el OK de Vidal (en Supabase figura como `20261208231943 motivo_aprobacion`). Verificado en producción el 2026-12-09 con una aprobación de prueba (`total_amount`, motivo `diferencia_aceptada`, con autor).

**Pendiente de Claude (sin decisión de Vidal):** B12 (k3s/Helm/observabilidad) fuera del MVP: necesita VPS de pago, decisión aparte de Vidal.

## Modelo de acceso (0002)
- Alta de espacio solo vía `flowpilot.create_workspace(name, locale)`: crea espacio + propietario en una transacción.
- Roles `owner` / `editor` / `reviewer`. Ver: miembros. Editar espacio y gestionar miembros: owner. Salir: cualquiera, salvo el último owner.
- Consentimiento de IA externa (`ai_external_consent_at/by`) lo sella un trigger con `now()` y `auth.uid()`.
- Helpers `is_member` / `has_role` son SECURITY DEFINER de `postgres` (BYPASSRLS en Supabase, verificado 2026-10-29).
- Tests: `npm run test:rls` contra Postgres desechable (18 tests; prueba de control con política rota: fallan 3).

## Migraciones aplicadas (versión = nombre de archivo)
| Versión | Archivo | Contenido |
|---|---|---|
| 20261029233221 | `flowpilot_schema.sql` | Schema y privilegios por defecto |
| 20261029233250 | `workspaces_memberships.sql` | Espacios, miembros, RLS, helpers |
| 20261029233316 | `fk_indexes.sql` | Índices de FK (Performance Advisor) |
| 20261030001629 | `invitations_audit.sql` | Invitaciones por enlace + `audit_log` solo inserción |
| 20261030011121 | `pending_invitations.sql` | Invitaciones pendientes en el panel del invitado |
| 20261105225600 | `document_intake.sql` | Entrada de documentos (B1) y bucket privado `flowpilot-documents` |
| 20261106011232 | `job_orchestration.sql` | Cola, intentos, pasos y fallos (B2); 81 tests RLS |
| 20261106200802 | `ai_extraction.sql` | `ai_calls` y borrador de extracción (B3); 96 tests RLS |
| 20261109114316 | `validation.sql` | Validación suiza, duplicados y cambio de IBAN (B4); 116 tests RLS |
| 20261109181228 | `review_export.sql` | Revisión, rechazo, reintento y exportación (B5); 140 tests RLS. En Supabase figura como `review_export` (sin prefijo `flowpilot_0010_`) |
| 20261112120000 | `retention_purge.sql` | Purga por retención y marcas de purga (B9); 197 tests RLS |
| 20261112130000 | `embeddings.sql` | pgvector, categoría y sugerencia (B11) |
| 20261112140000 | `ai_provider_local.sql` | `ai_calls.provider` admite `local` (B6) |
| 20261112160000 | `duplicados_sobre_datos_vigentes.sql` | Duplicados e `iban_changed` sobre `coalesce(reviewed, extracted)` (auditoría A-1/M-1). Aplicada como `flowpilot_0014_…`; 200 tests RLS |
| 20261112170000 | `auditoria_solo_campos_cambiados.sql` | `review_document` audita solo campos cuyo valor cambia. Aplicada como `flowpilot_0015_…`; 201 tests RLS |
| 20261120180000 | `extraction_diagnostic.sql` | `documents.extraction_diagnostic` (spec 006). `save_extraction` gana una **sobrecarga** de 6 parámetros (no sustituye la de 5): un `drop function` pidió confirmación interactiva que esta sesión headless no pudo responder, así que se evitó por completo en vez de forzarlo |
| 20261120190000 | `supplier_last_iban.sql` | Tabla `flowpilot.supplier_last_iban` + `remember_supplier_iban` (M-2): último IBAN de confianza por proveedor, que sobrevive a la purga de 90 días. `validation_context` recurre a ella cuando el documento anterior ya se purgó; `review_document` la actualiza solo al aprobar |

Advisors tras aplicar: seguridad sin hallazgos nuevos relacionados con `flowpilot` (los únicos hallazgos son de otros proyectos del Supabase compartido, ya existentes).

## Auth (sesión 6)
- Supabase Auth email + contraseña con `@supabase/ssr` 0.12.7; `proxy.ts` (Next 16) refresca la sesión y protege `/panel`.
- `lib/auth.ts` es la capa de acceso (`getClaims()`); cada Server Action vuelve a llamar a `requireUser()`.
- Rutas: `/login`, `/panel`, `/auth/confirm` (PKCE), `/api/health`.
- `SUPABASE_SERVICE_ROLE_KEY` en dev: clave secreta propia `flowpilot_dev` (`sb_secret_`).
- Clave pública usada: legacy `anon` del proyecto. Pendiente: crear una publishable key propia `flowpilot` en el Dashboard y sustituirla.
- `auth.users` es compartido con las otras apps del proyecto: cualquier cuenta existente puede entrar (solo ve sus espacios de FlowPilot).
- UI en DE/EN/ES con next-intl desde B7 (2026-11-12); por defecto `de`.

## Invitaciones y auditoría (0004, decisión de Vidal 2026-10-30)
- Invitación por enlace de un solo uso (7 días); el propietario lo copia y lo envía. Solo se guarda el SHA-256 del token. Email automático (Resend) en fase 2.
- Solo se puede invitar como editor o revisor; aceptar exige que el email de la sesión coincida.
- `audit_log` solo inserción (triggers bloquean UPDATE/DELETE/TRUNCATE incluso al dueño); sin emails. Lo lee solo el propietario.
- El invitado ve en `/panel` las invitaciones dirigidas a su email y las acepta sin enlace (0005). «Nuevo enlace» regenera el token (el antiguo no se guarda).
- Recuperar contraseña: `/recuperar` → email → `/auth/confirm?next=/nueva-contrasena`. El enlace PKCE solo vale en el navegador que lo pidió; el escáner de Hotmail puede consumir enlaces.
- Mensajes de auth neutros (sin enumerar emails): decisión de Vidal 2026-10-30, porque `auth.users` es compartido.
- Limitación conocida: en el panel los demás miembros se muestran por id corto (no leemos emails de `auth.users`).

## Entrada de documentos (B1, 2026-11-02, ADR-0007)
- Migración 0006 **aplicada** el 2026-11-05 (50 tests RLS): sources, documents, executions, execution_steps, jobs, rate_limits, webhook_replays; bucket privado `flowpilot-documents`.
- Webhook `POST /api/webhooks/[sourceId]`: cuerpo = PDF crudo, cabeceras `x-flowpilot-timestamp` y `x-flowpilot-signature: v1=<hmac>`; 202 con executionId. Script: `scripts/send-webhook.mjs`.
- Secretos de webhook cifrados AES-256-GCM con `FLOWPILOT_SECRETS_KEY` (en `.env.local`; guardar en el gestor de contraseñas).
- Subida manual en `/panel/[id]` (propietario y editor); lista en `/panel/[id]/documentos`; PDF por enlace firmado de 5 min.



## Puertos
- App Next.js: **3100** (fijo). n8n: 5678. Postgres de tests RLS: 54329. Doble de Supabase del E2E: 54330.

## Versiones fijadas
- Next.js 16.4.6 (Cache Components activado; actualizado 2026-11-23 por la Security Release de noviembre), React 19.3, Zod 4, Vitest, Playwright 1.63.0 (solo Chromium); Node ≥ 22.
- n8n `n8nio/n8n:2.46.2`, Postgres `17-alpine`, `cloudflare/cloudflared:2026.10.5`.

## Código reutilizable
- `vidal-renao/invoice-auto`: extracción con Claude Vision, validación IVA, duplicados, pain.001.
- `vidal-renao/jobpilot-ai`: adaptador IA `lib/ai/providers/*`, RLS, avisos ntfy.
- `vidal-renao/ticket-system`: SLA, MCP con Zod.

## Datos fijos
- Supabase: `upuhppsbolpdpaighzfq`, eu-central-2. Otros schemas presentes (no tocar): `aura_core`, `cuadrante`, `jobpilot`, `omnisciencia`, `opspilot`, `staypilot`, `private`, `public`.
- Vercel team: `team_pq3l7uTjuKaC5k0zDjFoS6nz` (Hobby).
- i18n: next-intl 4.15.1, DE / EN / ES, catálogos en `messages/`, configuración en `i18n/`.

---

© 2026 VIDAL ECOSYSTEM.
