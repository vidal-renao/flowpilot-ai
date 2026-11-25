# Spec 008 · Plano de automatización en remoto

- **Estado:** Aprobada por Vidal el 2026-11-25. Proveedor pendiente: Vidal se inclina por Infomaniak VPS Lite y lo gestionará más adelante.
- **Agente:** `architect`.
- **Viene de:** ADR-0001, ADR-0006, ADR-0008 y ADR-0014.
- **Motivo:** hoy n8n, su Postgres y el worker solo corren en el PC de Vidal (`docker/compose.dev.yml`). Con el PC apagado, la app en Vercel recibe y guarda documentos, pero no se procesa nada.

## Hallazgo que simplifica el diseño

El plano de automatización solo necesita **salida** a internet:

- worker → API en Vercel (`/api/jobs/claim`, `/api/jobs/{id}/release`)
- worker → n8n (red interna de Docker, `http://n8n:5678/webhook/...`)
- n8n → API en Vercel (`/api/steps/*`, `/api/executions/{id}/failed`)

Nadie de fuera llama a n8n ni al worker. En remoto **no hay que abrir puertos**: el panel de n8n se usa por túnel SSH y el túnel Cloudflare sigue siendo opcional.

Verificado el 2026-11-25 en otro PC (`DESKTOP-BDJM3LU`), con secretos temporales: el compose construye y arranca, Postgres queda sano, `/healthz` de n8n responde 200 y el worker llega a Vercel (401 esperado con un token que no es el de producción). Todo se borró después.

## Objetivo

Que el mismo plano de automatización corra 24/7 en una máquina remota con Docker, con paridad respecto a desarrollo, sin cambiar la app, la API, la base de datos ni los contratos.

## Alcance

| Entra | No entra |
|---|---|
| `docker/compose.remote.yml`: Postgres, n8n y worker, sin puertos públicos | Contratar el servidor (lo hace Vidal) |
| Rotación de logs, `restart: always`, límites de memoria | k3s, Helm y observabilidad (fase 2, ADR-0006) |
| `n8n:bootstrap` utilizable en remoto (sin `.env.local`) | Cambios en la API, Supabase o migraciones |
| Copia diaria de la base de n8n (`pg_dump`) y restauración probada | Mover el schema `n8n` a Supabase |
| Runbook `docs/runbooks/automatizacion-remota.md` | Despliegue sin OK de Vidal |
| ADR-0016 con el proveedor elegido | |

## Requisitos

**REQ-008-01.** THE `compose.remote.yml` SHALL publicar n8n solo en `127.0.0.1` y no exponer ningún otro puerto.
- CA: `docker compose config` no contiene puertos ligados a `0.0.0.0`.

**REQ-008-02.** THE worker SHALL exigir `API_BASE_URL` explícita en remoto (sin el valor por defecto `host.docker.internal`).
- CA: sin la variable, `docker compose config` falla con un mensaje claro.

**REQ-008-03.** THE servicios SHALL reiniciarse solos tras un reinicio del servidor y SHALL limitar sus logs (`json-file`, 10 MB × 3).

**REQ-008-04.** THE `n8n:bootstrap` SHALL aceptar el fichero de compose como parámetro y SHALL poder omitir la comparación con `.env.local` cuando la app no corre en esa máquina, sin imprimir nunca valores de tokens.

**REQ-008-05.** THE copia de la base de n8n SHALL ejecutarse a diario, conservar 7 días y SHALL restaurarse con éxito al menos una vez antes de dar el entorno por bueno.

**REQ-008-06.** THE requisitos mínimos del servidor SHALL ser: 2 GB de RAM, Docker Engine con el plugin Compose, salida HTTPS y acceso SSH con clave.

## No funcionales

- Secretos solo en `docker/.env` del servidor, permisos `600`; nunca en el repo.
- El worker mantiene `read_only`, `cap_drop: [ALL]` y `no-new-privileges`.
- CI valida `compose.remote.yml` igual que `compose.dev.yml`.

## Decisión pendiente de Vidal

| Opción | Coste | Ubicación | Nota |
|---|---|---|---|
| PC de Vidal (situación actual) | 0 | Casa | Depende de que el PC esté encendido |
| Oracle Cloud Always Free | 0 | UE | Tarjeta para verificar; capacidad y reclamación de VMs inactivas |
| Infomaniak VPS Lite | desde CHF 2,70/mes (2 GB) | Suiza | Recomendada |
| Hetzner CX23 | ≈ €5,49/mes + IPv4 | Alemania | Subida de precio en 2026; disponibilidad irregular |

## Riesgos

- R1 · El servidor cae: los trabajos esperan en la cola de Supabase y se procesan al volver (ADR-0001). Sin pérdida.
- R2 · Un token se filtra en el servidor: se rota con `docs/runbooks/rotar-tokens.md`.
- R3 · Dos workers a la vez (PC y servidor): `claim_jobs` ya reparte sin duplicar, pero se apaga el del PC para no duplicar sondeo.

## Reversión

Parar el compose remoto y volver a arrancar `compose.dev.yml` en el PC. Sin cambios de datos.

---
© 2026 VIDAL ECOSYSTEM.
