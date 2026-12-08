# Runbook · Privacidad del material de demo

Spec 006 (FP-Q10). Úsalo **antes** de grabar, capturar o enseñar FlowPilot AI a alguien fuera del proyecto (Upwork, LinkedIn, portfolio). Constitución §1.3: publicar es decisión de Vidal; este runbook no publica nada.

## 1. Qué es verdad hoy (para no prometer de más)

| Tema | Estado | Fuente |
|---|---|---|
| Proveedor de extracción | `local`: reglas deterministas sobre el texto del PDF, **sin red, sin clave y sin coste**. Ningún documento sale hacia un tercero | ADR-0012, `lib/ai/providers/local.ts` |
| OCR | **No hay.** Un PDF escaneado (sin capa de texto) acaba en revisión humana con el aviso «sin texto legible» | spec 006 |
| Precisión | No hay cifra comercial. El conjunto sintético (`npm run eval:extraction`) detecta regresiones; **no** es una medida con documentos reales | spec 006 §3 |
| Quién procesa | n8n, su Postgres y el worker corren en **el PC de Vidal**. Con el PC apagado la app recibe documentos pero no los procesa (hasta Spec 008) | `desplegar.md` §1 |
| Base de datos | Supabase de Zúrich **compartido con otras apps con datos reales**. Solo datos de prueba en FlowPilot hasta el primer cliente | ADR-0014, `MEMORY.md` |
| Región de funciones | `fra1` (Vercel no tiene región suiza); aceptado solo con documentos de prueba | `MEMORY.md` M-6 |
| Planes | Vercel Hobby (uso no comercial) y Supabase Free, sin backups de pago | ADR-0014 |

## 2. Qué documentos usar

- [ ] Solo PDFs de `tests/eval/fixtures/` y `tests/contract/fixtures/`, o facturas inventadas con el mismo criterio. **Nunca** una factura real de un proveedor o cliente, ni siquiera «anonimizada a mano».
- [ ] El IBAN de la demo es el de ejemplo público (`CH93 0076 2011 6238 5295 7`), no una cuenta real.
- [ ] Los nombres de empresa y los UID (`CHE-…`) son inventados. Si un UID inventado coincidiera con uno real, cámbialo.
- [ ] La cuenta de demo es un espacio nuevo con solo datos de prueba, no un espacio que ya tenga documentos reales.

## 3. Antes de capturar o grabar

- [ ] Cierra el resto de pestañas, el gestor de contraseñas y las notificaciones del sistema.
- [ ] No enseñes `.env`, `docker/.env`, el panel de Vercel/Supabase con variables a la vista ni la pestaña de credenciales de n8n.
- [ ] En n8n, la lista de ejecuciones y las credenciales no se muestran: el campo «Value» de «FlowPilot API» es el token de servicio.
- [ ] La barra de direcciones muestra la URL de producción, no una URL de preview con el nombre del equipo si no quieres enseñarla.
- [ ] El email de la sesión es el de la cuenta de demo, no el personal.
- [ ] El panel de Supabase compartido **no** se enseña: lista schemas de otras apps (`aura_core`, `cuadrante`, `jobpilot`…).
- [ ] Idioma de la interfaz: alemán, que es el mercado objetivo. Cadenas ya revisadas (PR #53).

## 4. Qué decir y qué no decir

- Sí: «lee el texto del PDF con reglas deterministas, sin enviarlo a ninguna IA externa», «lo dudoso va a revisión humana», «cada aprobación queda en un registro de auditoría de solo inserción».
- No: «reconoce facturas escaneadas» (no hay OCR), «X % de precisión» (no hay medición con documentos reales), «funciona 24/7» (hoy depende del PC de Vidal), «datos en Suiza» sin añadir que las funciones de Vercel están en `fra1`.
- El caso de fallo técnico se puede enseñar con honestidad: un PDF corrupto entra en el protocolo de reintentos (ADR-0008) y un escaneado sin texto se marca «sin texto legible», sin fingir una lectura.

## 5. Después

- [ ] Revisa la grabación entera antes de subirla: pausa en cada pantalla con una URL, un email o un token.
- [ ] Si algo sensible llegó a salir en pantalla, **no publiques**: rota lo que se vio con el runbook que corresponda (`rotar-tokens.md`, `rotar-clave-secretos.md`, `rotar-service-role.md`).
- [ ] Borra los documentos de demo del espacio si ya no hacen falta (la purga automática los elimina a los 90 días, ADR-0005).

---
© 2026 VIDAL ECOSYSTEM.
