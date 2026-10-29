# Constitución de FlowPilot AI

Reglas no negociables. Ningún agente, spec ni PR puede saltárselas. Cambiarlas exige un ADR aprobado por Vidal.

## 1. Gobierno
1. Las decisiones de arquitectura se toman con Vidal. Ante una duda, se pregunta antes de decidir.
2. Nada de pago sin OK explícito de Vidal: VPS, Supabase Pro, Stripe, créditos de IA, Upwork Connects.
3. Publicar o desplegar solo cuando Vidal lo pida. Tras cada despliegue, informe del estado final.
4. Cada tarea la ejecuta un único agente (ver `AGENTS.md`); cada cambio deja entrada en `docs/journal/`.

## 2. Código
1. TypeScript estricto (`strict`, `noUncheckedIndexedAccess`). Prohibido `any` y `as unknown`.
2. Validación con Zod en todos los bordes: webhooks, endpoints `/steps/*`, respuestas de IA, variables de entorno.
3. Claves de IA, de CRM y `service_role` solo en el servidor. n8n nunca recibe claves; usa un token de servicio propio, rotado.

## 3. Base de datos (Supabase compartido con apps de clientes en producción)
1. Todo vive en el schema `flowpilot` (y `n8n` para el motor). Nunca se toca `public` ni schemas de otras apps.
2. RLS activada **y forzada** en cada tabla. El acceso se decide por pertenencia al espacio de trabajo.
3. Cambios de schema solo por migraciones en `supabase/migrations/`.
4. Nada de triggers en `auth.users`.
5. Antes de borrar cualquier objeto: revisión exhaustiva de dependencias y confirmación de Vidal.

## 4. IA y datos
1. La IA nunca escribe datos finales sin validación determinista en código.
2. Lo dudoso (confianza baja o regla fallida) va a la bandeja de revisión humana.
3. Nada se envía a terceros (CRM, email, clientes) sin aprobación humana.
4. La app nunca depende de que n8n esté encendido para guardar datos: todo se guarda y encola antes.

## 5. nDSG
1. Datos mínimos a la IA: solo el documento a extraer; nunca historiales ni datos de otros espacios.
2. Consentimiento explícito por espacio de trabajo antes de usar proveedores fuera de Suiza (OpenAI, Anthropic).
3. `audit_log` solo inserción.
4. Logs con ids y métricas, nunca contenido de documentos ni datos personales en claro.
5. Retención documentada en ADR (ver ADR-0005).
6. Modelo de amenazas en `docs/` antes del primer cliente real.

## 6. DevOps
1. Todo lo que corra fuera de Vercel va en contenedores y se despliega con Helm desde `deploy/`. Nada se configura a mano en el servidor.
2. Cada cambio pasa por el pipeline: lint, tipos, tests, build, escaneo de imagen (Trivy), staging, aprobación de Vidal y producción.
3. Imágenes sin root, con límites de CPU y memoria y NetworkPolicy.
4. Secretos con Sealed Secrets en el repo y variables de entorno en Vercel; nunca en claro en Git.
5. Métricas, logs y alertas desde el primer despliegue. Backups con restauración probada.
6. Runbooks en `docs/runbooks/`: desplegar, revertir, rotar secretos, restaurar.
7. Alcance de k3s y entorno dev según ADR-0006.

---

© 2026 VIDAL ECOSYSTEM.
