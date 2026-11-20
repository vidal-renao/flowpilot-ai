# Auditoría independiente del MVP · FlowPilot AI

- **Qué es:** la revisión independiente que exige `AGENTS.md` («`security` no puede aprobar sus propios cambios»). Cierra el pendiente **S4**, abierto desde B2.
- **Fecha:** 2026-11-12 · **Agente:** `reviewer` · Rama `chore/auditoria-mvp`.
- **Alcance:** todo el MVP tal como está en `main` (B1–B11), con atención a lo integrado el 2026-11-12: B6 (`lib/ai/**`), B7 (`i18n/`, `messages/`, `app/(app)/**`), B8 (`vercel.json`, `next.config.ts`, runbooks), B9 (`docs/SECURITY.md`, purga) y B11 (embeddings y sugerencia de categoría).
- **Vara de medir:** `docs/constitution.md` regla por regla, las specs de `specs/` con sus requisitos EARS y los ADR de `docs/adr/`, sobre todo el 0012.
- **Método:** lectura del código, no de los informes. Se ha comprobado contra la base real (`upuhppsbolpdpaighzfq`, **solo lectura**) y contra un Postgres desechable propio en el puerto 54340 con las trece migraciones aplicadas desde cero, con pruebas de explotación escritas para esta auditoría. Donde un documento afirma algo que el código no hace, está anotado como hallazgo.
- **Ningún valor de ningún secreto aparece en este documento.** No se ha modificado código de producción, ni migraciones, ni tests: la entrega es este informe.

---

## 0. Estado tras los arreglos (2026-11-12, posterior a la auditoría)

**Verified:** A-1 y M-1 corregidos con la migración 0014 (`20261112160000`, aplicada en Zúrich; 3 pruebas nuevas en `tests/rls/validation.test.ts`, 200 pruebas RLS en verde). M-3 corregido (la Edge Function exige el bearer `service_role`; la clave publicable devuelve 401). M-5 corregido (cabeceras en `next.config.ts`). CI en verde (app, rls, e2e, compose, worker-image).
**M-6 — cerrado como documental (2026-11-13, reconfirmado 2026-11-20):** `zrh1` no existe en Vercel (daba «Invalid region selector» al desplegar); `vercel.json` se corrigió a `fra1` (la región de Vercel más cercana a Suiza) desde el primer despliegue. Verificado de nuevo hoy con `mcp__MCP_Vercel__get_deployment` contra el despliegue de producción vigente (`dpl_A92dWSYcbT3V1BJJFqqaDJSSs8Xg`, commit `3701bbd`): `regions: ["fra1"]`, sin cambios. Documentado en `MEMORY.md` (2026-11-13), `docs/SECURITY.md` RR-17 y `docs/runbooks/desplegar.md`. Riesgo real y aceptado **solo con documentos de prueba** (ADR-0014): antes de facturas reales de un cliente, decisión de Vidal (base legal nDSG para un encargado en la UE, o mover la app a Suiza en el VPS de B12).
**M-4 — cerrado (2026-11-20):** `flowpilot-embed` valida con `zod@4` (por `npm:` en Deno) y hay un job `edge-function` en CI con `deno check` sobre el archivo, con `deno.json` propio en `supabase/functions/` (`compilerOptions` estrictas). La excepción que señalaban §2.1 y §2.2 de esta auditoría queda cerrada.
**M-2 — cerrado (2026-11-20).** Vidal decide, vía `AskUserQuestion`, guardar el último IBAN por proveedor en una tabla aparte (`flowpilot.supplier_last_iban`) que sobrevive a la purga de 90 días, en vez de aceptar que la alarma antifraude `iban_changed` solo cubra la ventana de retención. Migración `20261120190000_supplier_last_iban.sql`: tabla con solo clave normalizada del proveedor + IBAN + fecha (sin importes ni documento), RLS forzada sin políticas (solo acceden `review_document` y `validation_context`, ambas `SECURITY DEFINER`); `review_document` la actualiza únicamente al **aprobar**; `validation_context` recurre a ella cuando el documento anterior ya se purgó. Documentado en ADR-0005 y en `MEMORY.md`.
**Pending:** A-2 (sin copias ni PITR en plan gratuito), A-3 (MFA y protección de contraseñas filtradas en `auth.users` compartido), M-7. Las dos primeras requieren decisión o coste de Vidal.

## 1. Veredicto

**A un cliente suizo de pago, hoy no. A una demo o un piloto con datos que no sean de un cliente real, sí.**

Me mojo: el trabajo de seguridad de este MVP es, en lo que toca al aislamiento entre clientes y al control de la IA, **mejor que la media de lo que se despliega en producción**. Las trece tablas tienen RLS activada **y forzada**, `anon` no tiene ni `USAGE` sobre el schema, las cuarenta y cuatro funciones llevan `search_path = ''`, y he intentado romper el aislamiento entre espacios por veinte caminos distintos sin conseguirlo una sola vez (§3). La IA no escribe ningún dato final: `auto_approvable` se calcula y **nadie lo usa**, y el único camino a `aprobado` es `review_document` con una persona autenticada detrás. Eso está bien hecho y conviene decirlo.

Lo que lo bloquea para un cliente de pago no es el aislamiento, son cuatro cosas concretas:

1. **Los dos controles antifraude que justifican el producto no son fiables en el modo normal de operación del MVP** (A-1 y M-1). La detección de duplicados **se apaga en cuanto una persona corrige el número de factura**, y eso está demostrado con una prueba, no deducido. Y como el propio journal reconoce que hoy ningún documento alcanza confianza alta de extremo a extremo, corregir a mano no es la excepción: es el camino de todos los documentos. El producto se vende como «validación suiza: IVA, IBAN, duplicados»; ahora mismo lo de duplicados tiene un agujero sistemático.
2. **No hay copias de seguridad con restauración probada** (A-2). La constitución §6.5 lo exige literalmente y no hay ningún ADR que lo aplace. Los PDF de las facturas y los datos extraídos viven solo en un proyecto Supabase de plan gratuito, que `docs/runbooks/revertir.md` §3 reconoce que **no tiene restauración a un punto en el tiempo**. No figura entre los catorce riesgos residuales de `docs/SECURITY.md`.
3. **Las cuentas que aprueban facturas y leen IBAN no tienen segundo factor ni protección contra contraseñas filtradas** (A-3), sobre un `auth.users` compartido con seis aplicaciones más.
4. **Vercel Hobby no admite uso comercial** (M-7, ADR-0012 §3) y **no hay plano de procesamiento de producción**: n8n y el worker siguen solo en el PC de Vidal (`docs/runbooks/desplegar.md` §1). Un cliente que firme hoy tendría una aplicación que recibe facturas y no las procesa cuando Vidal apaga el ordenador.

Ninguno de los cuatro es un agujero de seguridad explotable desde fuera. Los dos primeros son los que de verdad pueden costar dinero: uno hace pagar dos veces la misma factura, el otro hace que un borrado o una corrupción sea definitiva.

**No hay hallazgos críticos.** No he encontrado ningún camino por el que un miembro de un espacio vea datos de otro, ningún sitio donde el contenido de una factura acabe en un log o en `audit_log`, ninguna escritura de datos finales que se salte la validación determinista, y ningún `grant` que deje una función de servicio al alcance del navegador. Las cuatro cosas se buscaron expresamente y las cuatro salieron limpias.

---

## 2. Hallazgos

Orden: crítico, alto, medio, bajo. Lo que está correcto pero es arriesgado va en §2.5 como riesgo, no como fallo.

### 2.1 Crítico

Ninguno.

### 2.2 Alto

#### A-1 · La detección de duplicados se apaga cuando una persona corrige el número de factura

- **Dónde:** `supabase/migrations/20261109114316_validation.sql:29-38` (`flowpilot.duplicate_key`), `:40-41` (el índice), `:62` y `:66-71` (`validation_context`).
- **Qué regla incumple:** constitución §4.1 y §4.2 en su intención (el dato que vale es el que confirma la persona), `specs/004-validacion-suiza/spec.md` REQ-B4-05 y la decisión D2, y ADR-0010 §2. Rompe además la coherencia interna del repo: `lib/review/corrections.ts:94-99` define `effectiveInvoice` como `reviewed ?? extracted`, y `flowpilot.suggest_category` (`20261112130000_embeddings.sql:127,136`) usa `coalesce(v_doc.reviewed, v_doc.extracted)`. B11 lo hizo bien; B4 no. Eso indica olvido, no decisión.
- **Cómo se nota:** `duplicate_key` y el índice leen **solo `documents.extracted`**, el borrador de la IA, y nunca `documents.reviewed`. Una persona corrige el número de factura en la revisión (que es lo que pasa casi siempre: el proveedor `local` deja el número en `null` cuando la etiqueta y el valor no están en la misma línea, cosa que el journal del 2026-11-12 reconoce como limitación conocida), aprueba, y la clave de duplicado de ese documento **se queda congelada en el valor equivocado para siempre**. La siguiente factura con ese mismo número entra como nueva.
- **Comprobado, no deducido.** Contra el Postgres desechable con las migraciones reales, caso C de la prueba:

  | Factura 1 | Factura 2 | Esperado | Obtenido |
  |---|---|---|---|
  | `extracted.invoice_number = "ESCANEO-ILEGIBLE"`, `reviewed.invoice_number = "F-002"`, aprobada, mismo CHE | `extracted.invoice_number = "F-002"`, mismo CHE, archivo distinto | `duplicate = true` | **`duplicate = false`** |

  Es exactamente el reenvío escaneado de nuevo que la decisión D2 dice que el SHA-256 solo no detecta, y que la clave proveedor+número existe para cubrir.
- **Qué lo arreglaría:** que `duplicate_key` y `supplier_key` se calculen sobre el dato vigente. Como `duplicate_key` es `immutable` y sostiene un índice, no vale cambiarla en sitio: hace falta una migración aditiva que cree una función nueva sobre `coalesce(reviewed, extracted)`, un índice nuevo sobre ella, y que `validation_context` pase a usarla; después se retira la vieja con su índice. **No lo he tocado**: es `supabase/**`, es ámbito del agente `db`, y cambiar un índice ya aplicado no es de las migraciones aditivas que ADR-0012 §2 autoriza sin preguntar. Necesita decisión de Vidal.

#### A-2 · No hay copias de seguridad con restauración probada

- **Dónde:** ausencia. `docs/runbooks/revertir.md` §3 lo reconoce («en el plan gratuito **no hay restauración a un punto en el tiempo**, así que lo que no esté en una copia no vuelve»). No hay runbook de restaurar, aunque la constitución §6.6 lo nombra entre los cuatro obligatorios: hay `desplegar`, `revertir`, `rotar-*` y `purga-de-retencion`, no hay `restaurar`.
- **Qué regla incumple:** constitución §6.5, literal: «Backups con restauración probada». Y §6.6, que exige el runbook de restaurar. Ningún ADR lo aplaza: ADR-0006 aplaza k3s y Helm, ADR-0012 §3 autoriza Hobby en Vercel, pero ninguno dice nada de copias.
- **Cómo se nota:** el día que una migración mal hecha, un `purge_expired` disparado por error (ver R-1) o un borrado accidental se lleve datos, no hay vuelta. Los PDF del bucket `flowpilot-documents` tampoco entran en ninguna copia descrita. Para un cliente suizo esto es además un problema de disponibilidad contractual, no solo técnico.
- **Qué lo arreglaría:** decidir el plan de copias (el PITR de Supabase es de plan de pago, así que esto cuesta dinero y necesita el OK de Vidal), escribir `docs/runbooks/restaurar.md` y **ejecutar una restauración de prueba** y dejarla anotada en el journal. Mientras no haya presupuesto: como mínimo un volcado periódico del schema `flowpilot` y del bucket a un sitio fuera del proyecto, y el riesgo escrito en `docs/SECURITY.md` §5, donde hoy no está.

#### A-3 · Las cuentas que aprueban facturas no tienen segundo factor ni protección de contraseñas filtradas

- **Dónde:** configuración del proyecto Supabase. Confirmado con el Security Advisor del proyecto real: `auth_leaked_password_protection`, nivel WARN, «Leaked password protection is currently disabled». No hay MFA configurado ni nada en el repo que lo pida.
- **Qué regla incumple:** no hay una regla de la constitución que lo diga con esas palabras, pero choca con §5 y con el propio modelo de amenazas: `docs/SECURITY.md` marca A9 (`auth.users` compartido) como activo y RR-8 como riesgo aceptado «porque solo ve sus propios espacios». Lo que RR-8 no dice es que esa cuenta, dentro de su espacio, **aprueba pagos y lee IBAN**, y que lo único que la protege es una contraseña sin comprobación contra filtraciones.
- **Cómo se explota:** relleno de credenciales. `auth.users` lo comparten siete aplicaciones (`aura_core`, `cuadrante`, `jobpilot`, `omnisciencia`, `opspilot`, `reservafacil`, `staypilot`); basta que una cuenta reutilice una contraseña ya filtrada en cualquier parte. Con la sesión dentro, el atacante ve los PDF de las facturas, los IBAN y los importes de todos los espacios de ese usuario, y si es `owner` o `editor` **aprueba y exporta**. Los mensajes de login son neutros a propósito (decisión del 2026-10-30), lo que ayuda contra la enumeración pero no contra esto.
- **Qué lo arreglaría:** activar «Leaked password protection» en el Dashboard (gratis, un interruptor, afecta a todas las apps del proyecto: decisión de Vidal porque es compartido) y exigir MFA al menos para el rol `owner` antes del primer cliente. Supabase Auth soporta TOTP. Añadir las dos cosas a `docs/SECURITY.md` §7.

### 2.3 Medio

#### M-1 · `iban_changed` salta en falso en cuanto una persona corrige el IBAN

- **Dónde:** `supabase/migrations/20261109114316_validation.sql:64` y `:75-83`.
- **Qué regla incumple:** lo mismo que A-1. ADR-0010 §2.3 dice «se compara con el último documento del mismo proveedor»; el código compara con el **borrador de la IA** de ese documento, no con lo que la persona confirmó.
- **Cómo se nota:** demostrado, casos A y B de la prueba. Factura 1: la IA lee un IBAN, la persona lo corrige al correcto y aprueba. Factura 2 llega con el IBAN **correcto**, el mismo que la persona confirmó. Resultado obtenido: `iban_changed = true`. Es un `fail`, así que el revisor tiene que marcar una casilla y escribir un motivo de 3 a 200 caracteres para aprobar una factura que no tiene nada de malo. Esto no abre un agujero, lo que hace es peor a medio plazo: **gasta la credibilidad de la única alarma que detecta el fraude de cambio de banco**. Una alarma que salta en falso se desmarca sin leerla, y el día que sea de verdad también se desmarcará.
- **Qué lo arreglaría:** el mismo cambio de A-1 (comparar contra `coalesce(reviewed, extracted)`). Se arreglan los dos de una vez.

#### M-2 · Tras la purga de 90 días, `iban_changed` deja de ver el IBAN anterior

- **Dónde:** `supabase/migrations/20261112120000_retention_purge.sql:144-151` (pone `extracted` y `reviewed` a `null`) contra `20261109114316_validation.sql:75-82` (que los necesita).
- **Qué regla incumple:** nada; es consecuencia buscada de la minimización de la constitución §5.1. El hallazgo es **documental**: `docs/SECURITY.md` RR-14 escribe esta consecuencia **solo para los duplicados** («la detección de duplicados deja de ver facturas más antiguas») y no dice que le pasa igual a `iban_changed`, que es la regla antifraude.
- **Cómo se nota:** comprobado, caso D de la prueba: con la factura anterior purgada, una factura del mismo proveedor con un IBAN nuevo da `iban_changed = false`. Un proveedor al que se le factura menos de una vez cada 90 días **nunca** disparará la alarma de cambio de banco. En una PYME suiza eso es la mayoría de los proveedores.
- **Qué lo arreglaría:** decisión de producto, no de código. O se guarda el último IBAN por proveedor y espacio en una tabla aparte que sobreviva a la purga (dato mínimo: CHE + IBAN + fecha, sin importes ni documento), o se acepta y se escribe en RR-14 y en el runbook de la purga que la alarma solo cubre la ventana de retención. Hay que decidirlo antes de vender «detección de cambio de IBAN».

#### M-3 · `flowpilot-embed` la puede llamar cualquiera que tenga la clave pública

- **Dónde:** `supabase/functions/flowpilot-embed/index.ts:16-30`. Confirmado contra el proyecto real: la función está `ACTIVE`, versión 1, con **`verify_jwt: true`**.
- **Qué regla incumple:** constitución §2.3 en su intención (lo del servidor se queda en el servidor). `supabase/functions/README.md` presenta «`verify_jwt`: sí» como si fuera la protección, y no lo es.
- **Cómo se explota:** `verify_jwt: true` significa «acepto cualquier JWT firmado por el proyecto», y eso incluye **la clave publicable, que va en el navegador de cada visitante** (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), y el token de sesión de cualquier usuario de cualquiera de las siete aplicaciones del proyecto. El cuerpo de la función no comprueba nada más: acepta cualquier `input` de hasta 4000 caracteres y lo pasa a `gte-small`. Cualquiera con la clave pública tiene un servicio de embeddings gratis a costa de la cuota del proyecto compartido, y puede saturarlo para que la sugerencia de categoría de FlowPilot deje de responder (que degrada bien, pero deja de dar propuestas). **No se filtra ningún dato de FlowPilot**: el texto lo pone quien llama.
- **Qué lo arreglaría:** Supabase no tiene un modo «solo `service_role`» para las Edge Functions, así que la comprobación va dentro: un secreto propio (`FLOWPILOT_EMBED_TOKEN`) en los secretos de la función, comparado en tiempo constante contra la cabecera `Authorization`, y `lib/server/embeddings.ts:110` mandando ese secreto en lugar de `SUPABASE_SERVICE_ROLE_KEY`. De paso se deja de enviar la clave `service_role` por la red en cada embedding, que es un segundo motivo para hacerlo.

#### M-4 · La Edge Function es el único borde sin Zod, y el único TypeScript que no se comprueba

- **Dónde:** `supabase/functions/flowpilot-embed/index.ts:26` (`(body as { input?: unknown } | null)?.input`, una aserción a mano) y `tsconfig.json:41-44`, que excluye `supabase/functions` de `tsc --noEmit`.
- **Qué regla incumple:** constitución §2.2, «Validación con Zod en **todos** los bordes», y §2.1 en su espíritu: es una aserción de tipo sin comprobar, justo lo que la regla prohíbe. Todos los demás bordes del sistema lo cumplen bien: `readServiceRequest` (`lib/server/service-route.ts:30`), el webhook, `lib/env.ts`, la salida de la IA, la respuesta de la propia Edge Function (`lib/server/embeddings.ts:23-27`). Este es el único que no.
- **Cómo se nota:** hoy no se nota, porque las comprobaciones a mano de las líneas 27-29 cubren el caso. Lo que se nota es mañana: `npm run typecheck` da verde con este archivo roto, así que un cambio futuro no tiene red.
- **Qué lo arreglaría:** Zod por `npm:` en Deno (`import { z } from "npm:zod@4"`) y un `tsconfig` propio en `supabase/functions/` con su paso en CI, o como mínimo `deno check` en el pipeline.

#### M-5 · Ninguna cabecera de seguridad en las respuestas

- **Dónde:** `next.config.ts` no tiene `headers()`. Las únicas cabeceras de seguridad del proyecto son las cuatro que pone a mano la ruta del PDF (`app/api/documents/[id]/pdf/route.ts:26-32`) y las dos del CSV (`app/api/exports/[id]/csv/route.ts:30-34`).
- **Qué regla incumple:** no hay regla explícita; es un incumplimiento de lo razonable para una aplicación que maneja facturas. Falta `Strict-Transport-Security`, `Content-Security-Policy`, `Referrer-Policy`, `Permissions-Policy` y `X-Frame-Options` para todo lo que no sea la ruta del PDF.
- **Cómo se nota:** importa más de lo normal aquí porque la aplicación **sirve contenido de un atacante desde su propio origen**: `app/api/documents/[id]/pdf/route.ts:22-33` devuelve el PDF subido con `content-disposition: inline` dentro de un `<iframe>` de la misma página de revisión. Está razonablemente hecho (`frame-ancestors 'self'`, `nosniff`, `no-store`), pero sin CSP global ni `sandbox` en el `iframe`, cualquier fallo del visor de PDF del navegador juega en el origen de la aplicación, con la sesión dentro. Y sin HSTS, la primera petición de cada sesión es degradable.
- **Qué lo arreglaría:** un bloque `headers()` en `next.config.ts` con HSTS, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictiva y una CSP; y `sandbox` en el `iframe` del visor (`allow-scripts allow-same-origin` es lo mínimo que necesita el visor nativo, hay que probarlo). La comprobación 7 de `docs/runbooks/desplegar.md` §5 es buena, pero mira los logs, no las cabeceras.

#### M-6 · La región `zrh1` puede no aplicarse, y eso es una transferencia de datos fuera de Suiza

- **Dónde:** `vercel.json:3` (`"regions": ["zrh1"]`). El propio `docs/runbooks/desplegar.md` §2 lo avisa: «Si el plan no admite elegir región, el despliegue lo dirá: quítalo y anótalo como deuda».
- **Qué regla incumple:** constitución §5.2 (consentimiento explícito antes de usar proveedores fuera de Suiza) y §5.1, si la región no es la que se cree. No he podido verificar el proyecto en Vercel desde esta auditoría: queda **sin comprobar**, y por eso es medio y no alto.
- **Cómo se nota:** si Vercel ignora `regions` en Hobby, las funciones corren en `iad1` (Virginia) y **el PDF completo de cada factura, el IBAN y los importes se procesan en Estados Unidos**, con el PDF descargado desde Zúrich a Virginia en cada extracción (`lib/server/extraction.ts:166`). Eso es exactamente lo que S5 y RR-4 se preocupan de evitar con el proveedor de IA, por una puerta que nadie ha mirado. La puerta de consentimiento de `lib/server/extraction.ts:46,68` solo cubre `openai` y `anthropic`; no cubre dónde corre la función.
- **Qué lo arreglaría:** comprobar la región efectiva tras el primer despliegue (el panel de Vercel la muestra por función) y dejarla escrita en `MEMORY.md`. Si no es `zrh1`, es un bloqueo para un cliente suizo hasta pasar a Pro. Añadir la comprobación a `docs/runbooks/desplegar.md` §5 como paso obligatorio, y a `docs/SECURITY.md` §2 como frontera de confianza propia: hoy B2 describe «App → Supabase» pero nadie describe «dónde corre la App».

#### M-7 · Vercel Hobby prohíbe el uso comercial

- **Dónde:** ADR-0012 §3 y el aviso al principio de `docs/runbooks/desplegar.md`. Está reconocido, no es un descubrimiento; lo anoto porque es un bloqueo duro del veredicto y no una deuda menor.
- **Cómo se nota:** el primer cliente de pago hace que el despliegue incumpla los términos de Vercel. Y el plan Hobby es también lo que ata A-2 (sin PITR) y M-6 (región).
- **Qué lo arreglaría:** Pro antes del primer cliente, con el OK de gasto de Vidal (constitución §1.2).

### 2.4 Bajo

| # | Hallazgo | Dónde | Regla | Qué lo arreglaría |
|---|---|---|---|---|
| B-1 | `write_audit` sigue ejecutable por `service_role`, mientras que `audit_as` sí se le revocó. Verificado en la base real: `write_audit` → `svc_exec = true`, `audit_as` → `false`. Quien tenga la clave `service_role` puede **insertar** entradas de auditoría con cualquier espacio, acción y actor | `20261030001629_invitations_audit.sql:241` (revoca de `public, anon, authenticated`, no de `service_role`) frente a `20261109181228_review_export.sql:211`, que sí lo hace bien | §5.3 se cumple (nadie borra ni modifica, probado), pero A10 dice que `audit_log` es «la única prueba de quién aprobó qué» y una prueba forjable vale menos | `revoke all on function flowpilot.write_audit(...) from service_role;` en una migración aditiva. Los triggers que la usan seguirán funcionando: corren como `postgres` dentro de un `security definer` |
| B-2 | La purga borra embeddings de documentos ya purgados **de todos los espacios**, aunque se la llame con `p_workspace`. No se cuentan en `documentsCleared`, no salen en la prueba en seco y no dejan entrada en `audit_log` | `20261112120000_retention_purge.sql:160-166` (el `delete` no filtra por `p_workspace` ni por el lote) | Choca con el principio «nunca mezcla espacios» que el resto del bloque sigue, y con §5 (auditoría de lo que se borra) | Filtrar por el lote de `pending`, o al menos por `p_workspace`, y contar lo borrado en el informe |
| B-3 | Las cabeceras de dos migraciones dicen «Estado: **SIN APLICAR** en Zúrich» cuando la base real demuestra que sí están aplicadas (existe `flowpilot.document_embeddings` con RLS forzada y las ocho funciones nuevas). El commit `333640d` y `MEMORY.md` dicen aplicadas; los archivos no se actualizaron | `20261112120000_retention_purge.sql:32` y `20261112130000_embeddings.sql:12` | §1.4 (trazabilidad) y los propios runbooks, que se leen para decidir qué aplicar | Actualizar las dos cabeceras con la fecha real. Importa: alguien que siga `docs/runbooks/purga-de-retencion.md` §5 creyéndose la cabecera aplicaría una migración ya aplicada |
| B-4 | `docs/SECURITY.md` §6 punto 6 dice que los vectores de embeddings «hoy no existen» y que «cuando llegue B11, la purga tendrá que incluirlos». B11 llegó y la purga **ya los incluye**. §3 (B1) dice «140 tests RLS»; son 197 | `docs/SECURITY.md` §6.6 y §3 | §1.4 | Actualizar. El código va por delante del modelo de amenazas, que es la dirección buena, pero el documento se lee como si no |
| B-5 | Las citas de la evidencia de S7 apuntan a sitios que ya no contienen lo que afirman: `lib/review/messages.ts:15-18` no tiene texto (B7 lo movió a los catálogos y el archivo solo tiene 15 líneas), y las líneas de `page.tsx` y `review-form.tsx` se han movido. **El control sí existe**: lista de reglas en `revision/[docId]/page.tsx:116-126`, casillas obligatorias en `review-form.tsx:98-104`, texto en `messages/*.json` → `reglas.iban_changed.fail`, verificado en los tres idiomas | `docs/qa/2026-11-12-b9-seguridad.md` §2, fila S7 | §1.4 | Recitar. Una evidencia que no se puede verificar donde dice no es evidencia |
| B-6 | `pdfTextLines` recorre todas las páginas del PDF sin límite de páginas ni de tiempo, y acumula en memoria un `Part` por fragmento de texto | `lib/ai/providers/pdf-text.ts:60-72` | Ninguna explícita | Un PDF de 4 MB puede traer decenas de miles de páginas. Con firma válida (o por subida manual de un `editor`) agota la función. Poner un techo de páginas y un `AbortSignal.timeout` |
| B-7 | La URL del webhook se construye con la cabecera `origin`, que la pone quien llama | `app/(app)/panel/[id]/intake-actions.ts:35` | Ninguna | Solo se la devuelve a quien envió el formulario, así que el daño es para uno mismo; pero una URL de webhook mal copiada por el cliente es un problema de soporte. Usar `VERCEL_URL` o una variable propia |
| B-8 | Los privilegios por defecto de la 0001 conceden a `authenticated` **`select, insert, update, delete` sobre toda tabla futura** del schema, y `execute` sobre toda función futura | `20261029233221_flowpilot_schema.sql:27-28` y `:39-40` | §3.2 en su espíritu: el valor por defecto debería ser cerrado | He verificado que las ocho migraciones posteriores **sí** revocan lo que no toca, y la base real lo confirma tabla por tabla y función por función (§3). Pero es un defecto abierto: la novena migración que se olvide de revocar deja una tabla escribible desde el navegador y nadie lo nota, porque RLS seguiría tapándolo hasta que una política falle. Cambiar el valor por defecto a solo `select` y conceder el resto explícitamente |
| B-9 | Las acciones de CI no están fijadas por SHA | `.github/workflows/ci.yml:20-21,46-47,56,69` | §6.2 en su espíritu | `actions/checkout@<sha>`. `permissions: contents: read` sí está bien puesto |
| B-10 | `/api/webhooks/*`, `/api/maintenance/purge`, `/api/exports/*` y `/api/documents/*` pasan por el `proxy`, que refresca la sesión de Supabase en cada petición | `proxy.ts:40` (el matcher excluye `api/health`, `api/jobs`, `api/steps`, `api/executions` y `api/engine-errors`, no estos) | Ninguna | No abre nada, pero mete una llamada a Supabase en el camino de cada webhook entrante y de cada ejecución del cron de purga, que no tienen cookies. Añadirlos al matcher |

### 2.5 Riesgos (correctos, pero conviene saberlos)

- **R-1 · La purga comparte token con el worker.** Ya está escrito como RR-11 en `docs/SECURITY.md` y la decisión está tomada, así que no es un hallazgo. Lo que añado: `docs/runbooks/desplegar.md` §3 manda poner `FLOWPILOT_WORKER_TOKEN` en Vercel con el mismo valor que usa el worker del PC de Vidal. Eso convierte RR-11 de riesgo de desarrollo en riesgo de producción: el contenedor del PC de Vidal tendrá un token que **borra datos de clientes en producción de forma irreversible** (`app/api/maintenance/purge/route.ts:9`), y A-2 dice que no hay vuelta atrás. El `FLOWPILOT_MAINTENANCE_TOKEN` que RR-11 propone debería ser condición del primer cliente, no propuesta.
- **R-2 · Toda la integridad de la aprobación se apoya en un único archivo.** `flowpilot.review_document` acepta el `p_validation` que le dan y lo guarda tal cual. Lo he comprobado: con `service_role` y `p_validation = '{"rules":[]}'` la función devuelve `approved` sin mirar nada. Es coherente con ADR-0011 (las reglas se recalculan en el servidor y la función es solo para `service_role`), y el navegador no la alcanza, verificado. Pero significa que lo único que separa al navegador de una aprobación con reglas falsas son las líneas 70-77 de `lib/server/review.ts`. Un refactor que se salte ese recálculo no rompe ningún test de la base. Valdría una comprobación de cordura en la propia función (que `p_validation` traiga las once reglas de `RULE_CODES`), no para sustituir el recálculo sino para que la base no acepte un resultado imposible.
- **R-3 · Hoy ningún documento alcanza confianza alta de extremo a extremo.** `readSupplierName` devuelve siempre `CONFIDENCE.position` = 0,6 (`lib/ai/providers/local.ts:402`), y `supplier_name` está en `REQUIRED_FIELDS` (`lib/ai/schema.ts:40`), así que `requiredConfidence` nunca pasa del 0,8 de `AI_MIN_CONFIDENCE`. Todos los documentos van a revisión. **Es lo correcto** según §4.2 y el journal lo reconoce. Lo anoto porque es la premisa de A-1: si todo pasa por corrección humana, un control que ignora las correcciones humanas no es un caso raro, es el caso normal.
- **R-4 · La categoría se guarda aunque la revisión falle después.** `revision/actions.ts:59-69` llama a `applyCategory` antes de `saveReview`, por orden expreso. Ya está en el journal y es defendible (son dos decisiones de la persona). Riesgo, no fallo.
- **R-5 · La categoría es texto libre de 60 caracteres sin catálogo por espacio.** Ya está en el journal. Consecuencia concreta para B11: `Material` y `Materialien` son categorías distintas, así que la fuente `proveedor` de `suggest_category` (que agrupa por `d.category`) irá dando propuestas cada vez peores a medida que crezca el histórico.
- **R-6 · `set_category` y `review_document` los puede usar cualquier miembro, incluido `reviewer`.** `20261112130000_embeddings.sql:88` y `20261109181228_review_export.sql:70` solo comprueban `actor_role(...) is not null`, no el rol concreto. Coincide con ADR-0011 («revisan owner/editor/reviewer») y con la pantalla (`revision/[docId]/page.tsx:67`), así que es correcto. Lo anoto porque el día que exista un cuarto rol de solo lectura, estas dos funciones se lo tragarán sin cambiar.
- **R-7 · Rotar `FLOWPILOT_SECRETS_KEY` sigue sin soporte en el código** (RR-9, `lib/secrets.ts:8-10`). Confirmado: el llavero se construye con una sola versión. El runbook lo resuelve a mano. Lo dejo como riesgo porque ya está identificado y tiene plan.
- **R-8 · El límite del bucket (10 MB) y el de Vercel (4 MB) no coinciden.** Verificado en el proyecto real: `flowpilot-documents` es privado, `file_size_limit = 10485760`, `allowed_mime_types = ['application/pdf']`. No es un fallo (las subidas pasan por el servidor, que corta antes), pero el día que se implemente la subida directa del navegador a Storage con URL firmada —que es la mejora que `desplegar.md` §2 propone para pasar de 4 MB— el límite efectivo pasará a ser el del bucket y nadie habrá decidido ese número.
- **R-9 · S2 no se puede verificar desde aquí.** `NTFY_URL` está en el `.env.local` de Vidal. Lo que sí he verificado es el código: `lib/server/notify.ts:22` y `:28` mandan solo id de ejecución, código, id de ejecución de n8n e id de workflow. **Sin datos personales ni contenido de documentos.** La mitigación de S2 depende de un valor que ninguna auditoría puede comprobar sin acceso a esa máquina.

---

## 3. Qué se comprobó y salió bien

Esto es lo que esta auditoría **sí** cubre, para que se sepa qué está respaldado.

### 3.1 Pipeline, ejecutado desde el worktree

| Comprobación | Resultado |
|---|---|
| `npm run lint` | verde, 0 avisos |
| `npm run typecheck` | verde (`next typegen` + `tsc --noEmit`) |
| `npm test` | verde, **417 tests** en 29 archivos |
| `npm run test:rls` | verde, **197 tests** en 9 archivos, contra un Postgres desechable propio en el puerto **54340** (`/var/tmp/fp-pg-audit`, PostgreSQL 16.15 con pgvector 0.6.0), con las trece migraciones aplicadas desde cero por `resetDatabase()` |
| `npm run build` | ejecutado como parte del pipeline; sin errores |

### 3.2 Constitución, regla por regla

| Regla | Resultado |
|---|---|
| **§2.1** sin `any` ni `as unknown` | **Cumple.** `grep` sobre `app/`, `lib/`, `i18n/`, `worker/`, `proxy.ts`, `scripts/`, `supabase/` y `tests/`: **cero** apariciones de `any` como palabra, cero `as unknown`, cero `as any`, cero `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` o `eslint-disable`, cero aserciones de no-nulo. `tsconfig.json` tiene `strict` y `noUncheckedIndexedAccess`. La única excepción es M-4 |
| **§2.2** Zod en todos los bordes | **Cumple**, con la excepción de M-4. Webhook, `/steps/*`, `/jobs/*`, `/executions/*`, `/engine-errors`, `/maintenance/purge` (todos por `readServiceRequest`, `lib/server/service-route.ts:30`), salida de la IA (`lib/ai/schema.ts` + `extraction.ts:99`), respuesta de `flowpilot-embed` (`embeddings.ts:115`), variables de entorno (`lib/env.ts`), Server Actions y parámetros de ruta (`z.uuid()` en las cinco rutas de API y en la pantalla de detalle) |
| **§2.3** claves solo en el servidor | **Cumple.** `lib/supabase/admin.ts`, `lib/secrets.ts` y los once archivos de `lib/server/**` llevan `import "server-only"`. Las únicas variables leídas por nombre literal con prefijo `NEXT_PUBLIC_` son la URL y la clave publicable (`lib/env.ts:26-29`) |
| **§3.1** solo el schema `flowpilot` | **Cumple.** Único objeto fuera: el `insert into storage.buckets` de `20261105225600_document_intake.sql:321`, autorizado por ADR-0002/0007 y guardado por un `if exists` sobre el schema. Cero referencias a `public.` o a los schemas de las otras siete apps |
| **§3.2** RLS activada **y forzada** en cada tabla | **Cumple, verificado en la base real.** Las **13** tablas de `flowpilot` con `relrowsecurity = true` y `relforcerowsecurity = true`, todas con al menos una política. `anon` no tiene `SELECT` en ninguna |
| **§3.3** cambios solo por migraciones | **Cumple.** 13 migraciones; el estado de la base real coincide con ellas tabla por tabla, columna por columna y función por función |
| **§3.4** nada de triggers en `auth.users` | **Cumple.** Cero `create trigger` sobre `auth.users`. Hay siete claves ajenas que la referencian (ver §5, nota) |
| **§4.1** la IA nunca escribe el dato final | **Cumple, y bien.** `save_extraction` escribe `documents.extracted`, que es borrador por contrato (`20261106200802_ai_extraction.sql:63`). El único camino a `aprobado` es `review_document` con `p_approve` (`20261109181228_review_export.sql:101`), que solo tiene `service_role`, al que solo llega una Server Action con `requireUser()` detrás. `suggest_category` propone y no escribe (verificado: es `stable`, devuelve una tabla, y el dato lo escribe `set_category` con la persona). `auto_approvable` se calcula en `lib/validation/rules.ts:60` y **no se lee en ningún sitio**: lo verifiqué con `grep` por todo el repo |
| **§4.2** lo dudoso va a revisión | **Cumple.** `finish_for_review` deja el documento en `revision` y exige que exista el paso `extract` en `ok`. Para aprobar con errores, `review_document:77-84` obliga a que **cada** regla en `fail` esté en `p_confirmed` y a un motivo de 3 a 200 caracteres |
| **§5.1** dato mínimo a la IA | **Cumple.** El proveedor recibe el PDF y `{ locale }`, nada más (`lib/ai/types.ts:9,17`). El texto que se vectoriza lleva solo proveedor, CHE, moneda y descripciones de línea, **nunca IBAN, importes ni fechas** (`lib/embeddings/text.ts:21-24`), recortado a 4000 caracteres |
| **§5.2** consentimiento antes de proveedores fuera de Suiza | **Cumple hoy.** `lib/env.ts:68-70` **impide arrancar** con `openai` o `anthropic`; `extraction.ts:46,68` bloquea sin `ai_external_consent_at`. Salvedad: M-6, que es una salida de datos que esta puerta no cubre |
| **§5.3** `audit_log` solo inserción | **Cumple, y es fuerte.** Comprobado contra la base desechable: con el rol `service_role`, `delete from flowpilot.audit_log` y `update` dan `42501`. Ni el dueño ni `service_role` pueden. Salvedad: B-1, que es sobre insertar, no sobre borrar |
| **§5.4** logs sin datos personales | **Cumple.** Revisé **los 30 `console.*`** de `app/`, `lib/`, `worker/`, `scripts/` y `supabase/` uno por uno. Todos llevan ids, códigos, intentos, contadores o estados HTTP. Cero `JSON.stringify` en un log. El único que registra un objeto entero es `app/api/engine-errors/route.ts:13`, y su esquema (`lib/server/orchestration.ts:17-21`) es un `strictObject` de tres campos con expresión regular: dos ids y un nombre de nodo. Correcto. Los mensajes de error que viajan al cliente llevan solo `error.code`, nunca el mensaje de Postgres (`exports.ts:66`, `review.ts:140`, `category.ts:51`, `revision/[docId]/page.tsx:69`) |
| **§5.5** retención documentada en ADR | **Cumple** (ADR-0005), con las seis contradicciones ya recogidas honestamente en `docs/SECURITY.md` §6. Dos siguen necesitando un ADR de Vidal |
| **§5.6** modelo de amenazas en `docs/` antes del primer cliente | **Cumple.** `docs/SECURITY.md` es un documento serio: 11 activos, 7 fronteras, amenazas marcadas como contenidas/parciales/abiertas, 14 riesgos residuales con probabilidad e impacto, y lo que pasa si se filtra cada secreto con su runbook. Dice de sí mismo que no es independiente, que era lo correcto |
| **§6.2** pipeline con lint, tipos, tests, build y Trivy | **Cumple** para lo que existe: cuatro jobs, `permissions: contents: read`, Trivy con `--severity HIGH,CRITICAL --exit-code 1` sobre la imagen del worker, y comprobación de que no corre como root. Sin staging ni paso de producción, que es coherente con §1.3 y con que B10 esté pendiente |
| **§6.3** imágenes sin root, con límites | **Cumple** en lo verificable: CI comprueba `id -u != 0`, y `docker/compose.dev.yml` pone `read_only`, `cap_drop: [ALL]`, `no-new-privileges` y límites. NetworkPolicy es de k3s, aplazado por ADR-0006 |
| **§6.4** secretos nunca en claro en Git | **Cumple.** `docker/compose.dev.yml` solo usa `${VAR:?mensaje}`; los workflows de n8n no llevan secretos (hay un test); `.env.example` no tiene ni un valor; el CI del compose usa `ci-only` como relleno. Sealed Secrets es de k3s, aplazado |
| **§6.5** métricas, logs, alertas y **backups probados** | **No cumple** en backups: ver A-2. Alertas: solo ntfy en fallo, y es opcional. Prometheus/Grafana están aplazados por ADR-0006 |
| **§6.6** runbooks | **Cumple en 5 de 6.** Hay `desplegar`, `revertir`, `rotar-tokens`, `rotar-clave-secretos`, `rotar-service-role` y `purga-de-retencion`. Son buenos: pasos exactos, comprobación tras cada paso, vuelta atrás. Falta `restaurar` (A-2) |

### 3.3 Las cuatro cosas que se buscaron expresamente

**(a) Un camino por el que un miembro de un espacio vea datos de otro: no lo hay.** Escribí una batería de pruebas contra la base desechable, con dos espacios y tres usuarios (dueño de A, dueño de B, revisor en A), documentos aprobados con categoría y embeddings en cada uno. Como dueño de A, **no miembro de B**, probé veinte caminos:

| Intento | Resultado |
|---|---|
| `select` de `documents`, `document_embeddings`, `workspaces`, `memberships`, `audit_log`, `ai_calls`, `sources`, `invitations` de B | 0 filas en todos; la lectura de toda la tabla devuelve solo lo propio |
| `select content from flowpilot.document_embeddings` sin filtro (el texto de la factura) | Solo el del espacio propio. El `CONTENIDO-SECRETO-B` no aparece |
| Insertar una membresía propia en B | `42501`, viola la política de RLS |
| `update` de `workspaces` de B | 0 filas |
| `update` de `documents` del espacio propio | `42501`, sin privilegio de tabla |
| `insert` en `audit_log` | `42501` |
| `purge_expired`, `retention_candidates`, `mark_storage_purged`, `claim_jobs`, `ingest_document`, `save_embedding`, `set_category`, `suggest_category`, `actor_role`, `review_document` | `42501 permission denied for function`, las diez |
| `select secret_ciphertext from flowpilot.sources` | `42501`. Los privilegios por columna de la 0006 funcionan: `authenticated` ve nueve columnas de `sources` y esa no |
| `retention_days = 99999` | `23514`, violación del `check` |
| Como `reviewer` de A: ascenderse a `owner`, borrar al dueño, renombrar el espacio | 0 filas las tres. `create_invitation` → `42501 Solo el propietario puede invitar`. Y no ve `audit_log`, `jobs` ni `ai_calls`, que son solo del dueño |
| Como `anon`: cualquier cosa | `42501 permission denied for schema flowpilot`. `anon` no tiene ni `USAGE` |

- **`suggest_category` no mezcla espacios, probado de la forma difícil.** Monté dos documentos aprobados, uno en cada espacio, **con el mismo número CHE** y la misma dirección de vector, y pedí la sugerencia para un documento en revisión del espacio A. Devolvió solo `CATEGORIA-SECRETA-A`. La `CATEGORIA-SECRETA-B` no apareció ni por la fuente `proveedor` (que casa por CHE) ni por `similitud`. Y con `p_actor` de otro espacio, `42501 Sin permiso para ver sugerencias`.
- **Privilegios, verificados en la base real una a una.** Las 44 funciones de `flowpilot` llevan `search_path = ""` — **cero** sin fijar. `anon` no puede ejecutar ninguna. `authenticated` puede ejecutar exactamente nueve: las siete intencionadas que `MEMORY.md` ya tiene anotadas como aviso aceptado (`is_member`, `has_role`, `create_workspace`, `create_invitation`, `accept_invitation`, `my_pending_invitations`, `accept_invitation_by_id`) más `supplier_key` y `duplicate_key`, que son `immutable` sin `security definer` y solo transforman un jsonb que les dan. **Las 35 funciones de servicio están cerradas al navegador.** El Security Advisor del proyecto real no da **ningún** hallazgo de `flowpilot` aparte de ese aviso aceptado; todo lo demás que aparece es de las otras aplicaciones del proyecto.

**(b) Un sitio donde el contenido de una factura o un dato personal acabe en un log, en un mensaje de error o en `audit_log`: no lo hay.** Además de los 30 `console.*` (§3.2, §5.4), revisé lo que entra en `audit_log`: `review_document` guarda **los nombres de los campos corregidos**, no sus valores (`:106-107`); `document.approved` guarda la lista de códigos de regla confirmados, no el motivo escrito; `reject_document` guarda el motivo del enum, no texto libre; la purga guarda contadores por espacio. `document.categorized` guarda la categoría, que es una cuenta contable escrita por la persona y no un dato de la factura. Correcto. Y la Edge Function devuelve `model_error` sin detalles a propósito, «porque el mensaje del motor podría arrastrar el texto de entrada» (`index.ts:38`), que es exactamente el cuidado que hay que tener.

**(c) Una escritura de datos finales que no pase por validación determinista: no la hay.** Ver §3.2, §4.1. Lo verifiqué también por el otro lado: `grep` de `auto_approvable` por todo el repo confirma que se escribe y nunca se lee, así que **no existe ningún camino de aprobación automática**.

**(d) Un `revoke`/`grant` mal puesto que deje una función de servicio al alcance del navegador: no lo hay.** Las 35 funciones de servicio comprobadas una a una contra la base real (§3.3a). El único `grant` que sobra es B-1, y es a `service_role`, no al navegador.

### 3.4 Otras cosas comprobadas que están bien

- **Inyección de fórmulas en el CSV: contenida.** `lib/export/csv.ts:39-41` antepone un apóstrofo a las celdas que empiezan por `= + - @`, y el entrecomillado de `:46` está bien hecho (dobla las comillas, entrecomilla si hay `;`, `"`, CR o LF). El nombre del archivo que va en `content-disposition` se reduce a `[a-z0-9-]` (`:82-91`), así que no hay inyección de cabecera por el nombre del espacio.
- **Firma del webhook: bien.** HMAC-SHA256 sobre `"<timestamp>.<cuerpo>"`, comparación con `timingSafeEqual` y longitudes comprobadas antes (`lib/webhook/verify.ts:41-45`), ventana de 300 s, formato de firma anclado con expresión regular, y el hash de la firma guardado contra el reenvío (`webhook_gate`). El cifrado de los secretos es AES-256-GCM con IV aleatorio de 12 bytes y etiqueta verificada (`lib/crypto/secrets.ts:24-41`): correcto.
- **`isAuthorized` compara en tiempo constante de verdad** (`lib/server/service-auth.ts:29`): el `reduce` recorre todos los candidatos sin cortocircuitar. Y sin `FLOWPILOT_WORKER_TOKEN` definido la lista de candidatos queda vacía y el `reduce` devuelve `false`, así que las rutas del worker **rechazan** en lugar de abrirse. Verificado leyendo el flujo, y `lib/env.ts:71-73` exige además que los dos tokens sean distintos.
- **Redirección abierta: contenida.** `lib/safe-next.ts` rechaza lo que no empieza por `/`, lo que empieza por `//` o `/\`, lo de más de 512 caracteres y lo que lleva CR o LF.
- **El bucle de la cola no pierde datos.** `ingest_document` guarda y encola antes de que n8n intervenga, y `claim_jobs` / `release_job` trabajan con bloqueo caducable: cumple §4.4.
- **B7, idiomas: bien hecho.** Los tres catálogos tienen **301 claves hoja exactamente iguales**, verificado contando. Los tipos de `next-intl.d.ts` hacen que una clave mal escrita no compile. El idioma sale de `workspaces.locale` con la sesión del usuario (RLS decide; si no es miembro cae al idioma por defecto, `i18n/server.ts:21-26`), y la zona horaria está fijada a `Europe/Zurich` independientemente del idioma (`i18n/locales.ts:14`, `i18n/request.ts:15`). La negociación de `Accept-Language` maneja pesos `q`, `q=0`, `*` y cabeceras mal formadas.
- **B11, la parte visible: bien pensada.** La sugerencia no puede estorbar: promesa creada en el servidor, consumida con `use()` dentro de `<Suspense fallback={null}>`, con `Promise.race` a 3 s y un `.catch(() => [])` de último recurso (`revision/[docId]/page.tsx:26-34`). Pulsar una propuesta **no guarda nada**: solo rellena el campo (`category-field.tsx:55`). Y `applyCategory` solo llama a la base si el valor cambió, así que una revisión que no toca la categoría no deja auditoría (`category.ts:37`).
- **B6, el proveedor local: honesto.** Las reglas de confianza hacen lo que dicen, nunca se pisa un valor leído con uno derivado (`local.ts:421-427`), el IBAN solo se devuelve si cuadra el mod 97-10 (`:183`), las etiquetas llevan límite de palabra para que «Nettoyage» no valga como «net» (`:263`), y si la salida no cumpliera el esquema devuelve **todos los campos a null** en vez de entregar algo fuera de contrato (`:485-489`). Las reglas suizas (`uid.ts` con los pesos de eCH-0097, `amounts.ts` en céntimos enteros con tolerancia de 0,05) están bien.

---

## 4. Qué NO cubre esta auditoría

- **Pruebas de extremo a extremo.** No hay ninguna. `tests/e2e` no existe en `main` porque otro agente las está escribiendo en otra rama con Playwright; **no lo cuento como ausencia de pruebas**, pero sí digo qué se queda sin cubrir hasta que lleguen: que la sesión y las cookies funcionen de verdad en un navegador, que el `iframe` del PDF cargue, que el formulario de revisión mande lo que se cree, que el CSV se descargue y que los tres idiomas se vean. Todo eso hoy está probado por unidad con dobles, no contra la aplicación corriendo.
- **La aplicación en ejecución.** No he arrancado el servidor ni he usado la interfaz. Todo lo de interfaz sale de leer el código y los catálogos.
- **La seguridad del lado de Vercel.** No he inspeccionado el proyecto en Vercel: ni las variables de entorno que hay puestas, ni la región efectiva (de ahí M-6), ni la protección de los despliegues de vista previa, ni el firewall. **Los despliegues de Preview son un punto ciego que alguien debería mirar**: `desplegar.md` §3 manda poner las variables en Production **y Preview**, lo que significa que cualquier despliegue de vista previa de cualquier rama tendrá la `service_role` de producción y hablará con la base real.
- **n8n y el worker en ejecución.** Leí `docker/compose.dev.yml`, `docker/worker.Dockerfile`, `worker/*.ts` y los dos workflows JSON, pero no levanté el entorno. No he comprobado el contenido real del volumen `n8n_data` ni qué credenciales tiene dentro n8n.
- **Los valores de los secretos y el `.env.local` de Vidal.** Por diseño. De ahí R-9 (S2) y la salvedad de `FLOWPILOT_SECRETS_KEY` en `desplegar.md` §3.
- **El n8n expuesto por el túnel de Cloudflare.** `N8N_PUBLIC_URL` y la configuración del túnel no están en el repo.
- **Carga, concurrencia y rendimiento.** No he probado carreras entre el worker y la revisión, ni el comportamiento del índice HNSW con volumen real, ni el límite de 60 peticiones por minuto bajo presión. El Performance Advisor solo da `unused_index`, que es lo normal en tablas vacías.
- **Criptoanálisis.** He verificado que se usan las primitivas correctas de la forma correcta; no he auditado `node:crypto` ni pgvector.
- **Las otras seis aplicaciones del proyecto Supabase compartido.** El Security Advisor da hallazgos en `public`, `jobpilot`, `reservafacil`, `cuadrante` y `fieldforce` (tablas con RLS y sin políticas, funciones sin `search_path`, dos funciones `security definer` ejecutables por `anon` en `reservafacil`). **Están fuera del alcance de esta auditoría y no los he mirado**, pero importan a FlowPilot por A9: comparten `auth.users` y, si alguna de ellas tiene una clave `service_role` filtrada, FlowPilot cae con ella. Alguien debería auditarlas también.
- **El cumplimiento legal.** No soy abogado. Lo que digo de nDSG es sobre dónde están los datos y qué controles hay, no sobre si el conjunto basta. El DPA con Vercel y la política de privacidad siguen pendientes (RR-4 y A-3).

---

## 5. Estado de S1 a S7 según lo que veo

No según lo que digan los documentos. Donde discrepo de `docs/qa/2026-11-12-b9-seguridad.md`, lo digo.

| # | Hallazgo | Estado según el agente `security` | **Estado según esta auditoría** | Por qué |
|---|---|---|---|---|
| **S1** | Tokens legibles con `docker inspect` | Mitigado | **Mitigado en desarrollo, ABIERTO para producción** | Confirmo la mitigación en dev: `compose.dev.yml` usa solo `${VAR:?...}`, el worker corre `read_only`, `cap_drop: [ALL]`, `no-new-privileges` y sin root (lo comprueba el CI). Pero lo que lo cierra es «Sealed Secrets en el repo y variables de Vercel», y **no existe `deploy/`**: no hay ni un manifiesto. Está aplazado legítimamente por ADR-0006 a B12, así que no es un incumplimiento; es que S1 no se puede dar por mitigado para producción cuando el mecanismo que lo cierra no existe todavía. Y R-1 lo empeora: ese token ahora borra datos de producción |
| **S2** | `NTFY_URL` público legible por terceros | Mitigado | **Mitigado en el código, NO VERIFICABLE en la configuración** | Verifiqué `lib/server/notify.ts:22,28`: solo ids y códigos, nunca datos del documento. Esa parte está cerrada de verdad. El resto depende del valor de `NTFY_URL`, que está en el `.env.local` de Vidal, y **ninguna auditoría lo puede comprobar sin acceso a esa máquina**. El propio documento de B9 lo admite. Que lo confirme Vidal |
| **S3** | Sin runbook para `FLOWPILOT_SECRETS_KEY` ni `SUPABASE_SERVICE_ROLE_KEY` | Cerrado | **Cerrado** | Los dos runbooks existen, con pasos comprobables, verificación tras cada paso y vuelta atrás. Confirmo también el hallazgo que encontraron al escribirlos (R-7): `lib/secrets.ts:8-10` construye el llavero con una sola versión, así que la rotación no tiene ventana. Bien visto y bien documentado |
| **S4** | Ninguna revisión de seguridad ha sido independiente | Abierto | **CERRADO por este documento** | Es a lo que viene esta auditoría. Contexto limpio, sin preguntar a los demás agentes, comprobando contra el código y contra las dos bases. Con las condiciones de §1 y §6 |
| **S5** | Con un proveedor real, el PDF sale de Suiza | Mitigado (hoy no aplica) | **Mitigado para la IA, pero INCOMPLETO** | Confirmo lo que dicen: `lib/env.ts:68-70` impide arrancar con `openai` o `anthropic`, y `extraction.ts:46,68` bloquea sin consentimiento, con el proveedor `local` correctamente fuera de la puerta porque no sale a la red (verificado: `local.ts` y `pdf-text.ts` no hacen una sola llamada de red). Lo que S5 no cubre, y debería: **M-6**. Con la región equivocada en Vercel, el PDF completo sale de Suiza igualmente, por una puerta que esta mitigación no mira. S5 está mitigado para el proveedor de IA y abierto para la plataforma |
| **S6** | `documents.extracted` sin purga | Cerrado en código, pendiente de aplicar | **Cerrado y APLICADO** | Las dos migraciones **están aplicadas en Zúrich**, verificado contra la base real: existen `documents.purged_at`, `.storage_purged_at`, `document_embeddings` con RLS forzada y las ocho funciones nuevas, todas con `search_path = ''` y solo para `service_role`. Las cabeceras de los archivos siguen diciendo «SIN APLICAR» (B-3). La purga está bien hecha: prueba en seco, límite por pasada, idempotente, solo estados terminales, el PDF se borra antes de marcarlo, auditoría por lote y por espacio. Dos reservas: B-2 y, sobre todo, **M-2**, que es una consecuencia de la purga que nadie había escrito |
| **S7** | El cambio de IBAN debía mostrar el motivo | Cerrado | **Cerrado, pero el control que alimenta se apoya en una regla poco fiable** | El control existe y lo verifiqué donde está hoy, no donde dice el documento (B-5): la regla sale en la lista (`revision/[docId]/page.tsx:116-126`), aparece como casilla obligatoria (`review-form.tsx:98-104`), el texto está en los tres catálogos (`reglas.iban_changed.fail`, comprobado en `es` y `de`), y `review_document:81-83` rechaza la aprobación si el `fail` no está confirmado, con motivo de 3 a 200 caracteres. Todo eso está bien. **Lo que no está bien es la regla que lo dispara**: A-1 y M-1 demuestran que `iban_changed` salta en falso tras una corrección humana y se queda ciega tras la purga. S7 cerró la parte de interfaz; la parte de fondo se vuelve a abrir aquí |

**Resumen:** cerrados **S3**, **S4** (por esta auditoría), **S6** (y aplicado) y **S7** (con la reserva de A-1/M-1). **Mitigado en dev y abierto para producción: S1.** **Mitigado en el código y no verificable: S2.** **Mitigado para la IA e incompleto para la plataforma: S5.**

---

## 6. Qué haría yo antes del primer cliente suizo

Por orden, y separando lo que cuesta dinero de lo que no.

**Bloqueantes, sin coste:**
1. **A-1 y M-1**: que `duplicate_key`, `supplier_key` y `validation_context` usen `coalesce(reviewed, extracted)`. Es el hallazgo que más caro sale si se queda. Necesita migración y decisión de Vidal porque toca un índice ya aplicado.
2. **A-3**: activar «Leaked password protection» en Supabase (un interruptor) y decidir MFA para el rol `owner`.
3. **M-3**: secreto propio para `flowpilot-embed`, y dejar de mandar la clave `service_role` por la red en cada embedding.
4. **M-5**: bloque `headers()` en `next.config.ts` y `sandbox` en el `iframe` del visor.
5. **M-6**: comprobar la región efectiva en Vercel tras el primer despliegue y anotarla. Si no es `zrh1`, es bloqueante.
6. **R-1**: `FLOWPILOT_MAINTENANCE_TOKEN` propio para la purga, distinto del del worker.
7. **M-2**: decidir si se guarda el último IBAN por proveedor fuera de la retención, o si se deja escrito que la alarma solo cubre 90 días.
8. **B-1, B-2, B-3, B-4, B-5, B-8**: una tarde de trabajo entre todos, y dejan el repo diciendo la verdad sobre sí mismo.
9. Revisar la protección de los despliegues de **Preview** (§4): hoy llevarían la `service_role` de producción.

**Bloqueantes con coste, que necesitan el OK de Vidal (constitución §1.2):**
10. **A-2**: plan de copias con restauración probada y `docs/runbooks/restaurar.md`. Esto exige plan de pago en Supabase.
11. **M-7**: Vercel Pro.
12. Los dos ADR que `docs/SECURITY.md` §6 pide desde B9: la purga de `audit_log` a los 12 meses y el plazo de los metadatos del documento.

**Y una recomendación que no es un hallazgo:** auditar las otras seis aplicaciones del proyecto Supabase compartido. FlowPilot tiene la casa en orden; comparte el portal con seis vecinos a los que nadie ha mirado, y el Security Advisor ya avisa de varios.

---

## 7. Comprobaciones ejecutadas

| Comprobación | Resultado |
|---|---|
| `npm run lint` | verde |
| `npm run typecheck` | verde |
| `npm test` | verde, 417 tests / 29 archivos |
| `npm run test:rls` | verde, 197 tests / 9 archivos, Postgres desechable propio en el puerto 54340 (`/var/tmp/fp-pg-audit`) |
| `npm run build` | verde |
| `grep` de `any`, `as unknown`, `as any`, `@ts-*`, `eslint-disable`, aserciones de no-nulo | cero apariciones |
| Revisión de los 30 `console.*` del repo, uno por uno | solo ids, códigos, contadores y estados HTTP |
| RLS activada y forzada, 13 tablas, **base real** | 13/13 |
| Las 44 funciones con `search_path`, **base real** | 44/44 |
| Privilegios de tabla, columna y función de `anon`, `authenticated` y `service_role`, **base real** | coinciden con las migraciones; `anon` sin `USAGE` sobre el schema |
| Security Advisor del proyecto real | ningún hallazgo nuevo de `flowpilot`; solo el aviso ya aceptado en `MEMORY.md` y el de contraseñas filtradas (A-3) |
| Performance Advisor | solo `unused_index` (normal en tablas vacías) |
| Batería propia de 20 intentos de salto entre espacios, como dueño ajeno, como `reviewer` y como `anon` | ninguno tuvo éxito |
| Prueba propia de `suggest_category` con el mismo CHE y el mismo vector en dos espacios | no mezcla |
| Prueba propia de `validation_context` con correcciones humanas y tras la purga (4 casos) | **2 fallos confirmados**: A-1 (duplicado) y M-1 (IBAN). Más M-2 tras la purga |
| Prueba propia: `audit_log` no se puede borrar ni modificar ni con `service_role` | `42501` en los dos |
| Prueba propia: `write_audit` con `service_role` | **se puede** (B-1) |
| Prueba propia: `review_document` con `p_validation` inventado | devuelve `approved` (R-2); inalcanzable desde el navegador |
| Estado real del bucket `flowpilot-documents` | privado, 10 MB, solo `application/pdf` |
| Estado real de `flowpilot-embed` | `ACTIVE`, versión 1, `verify_jwt: true` (M-3) |
| Claves de los tres catálogos de `messages/` | 301 hojas, idénticas en `de`, `en` y `es` |
| Migraciones aplicadas en Zúrich frente a las cabeceras de los archivos | **discrepan** (B-3) |

Nada se escribió en la base real: todas las consultas fueron de lectura. No se aplicó ninguna migración, no se borró nada y no se tocó código de producción, migraciones ni tests.

---

© 2026 VIDAL ECOSYSTEM.
