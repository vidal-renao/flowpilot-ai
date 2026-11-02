# ADR-0007 · Secretos de webhook, Storage y límite de peticiones

- **Estado:** Aceptado
- **Fecha:** 2026-11-02
- **Decide:** Vidal Reñao Lopelo

## Contexto
El diseño (tabla `sources`) decía guardar el secreto HMAC «como hash». Con un hash no se puede verificar una firma HMAC: el servidor necesita el secreto original. Además había que fijar cómo se suben los PDFs y cómo limitar peticiones en Vercel, donde la memoria no se comparte entre instancias.

## Decisión
1. **Secreto HMAC cifrado en la app.** AES-256-GCM con la clave `FLOWPILOT_SECRETS_KEY` (32 bytes, solo en el servidor). En `flowpilot.sources` se guarda `secret_ciphertext` (iv + texto cifrado + tag) y `secret_key_version` para rotar la clave. El secreto se muestra una sola vez al crearlo o rotarlo.
2. **Firma:** `X-FlowPilot-Signature: v1=<hex HMAC-SHA256(secreto, "<timestamp>.<cuerpo>")>` y `X-FlowPilot-Timestamp` (segundos Unix). Ventana de 300 s, comparación en tiempo constante y rechazo de firmas repetidas dentro de la ventana.
3. **Storage solo desde el servidor.** Bucket privado `flowpilot-documents`; la app sube con `service_role` tras comprobar permisos y entrega enlaces firmados de 5 minutos. Sin políticas nuevas en `storage.objects` (schema compartido). Ruta: `<workspace_id>/<document_id>.pdf`.
4. **Límite de peticiones en la base:** `flowpilot.rate_limits` por fuente y minuto (60/min por defecto). Sustituible por Vercel Firewall o Upstash más adelante.

## Consecuencias
- (+) Ningún secreto en claro en la base; rotación posible por espacio y por clave.
- (+) No se toca `vault` ni las políticas de `storage.objects`.
- (−) Perder `FLOWPILOT_SECRETS_KEY` invalida todos los webhooks (habría que rotarlos). Va al gestor de contraseñas y al runbook de secretos.
- (−) El contador en la base añade una escritura por petición.

## Alternativas descartadas
- Supabase Vault: escribe en el schema `vault` compartido (constitución §3.1).
- Token Bearer: no firma el contenido ni protege contra reenvíos.
- Subida directa desde el navegador: exige políticas en `storage.objects`.

---
© 2026 VIDAL ECOSYSTEM.
