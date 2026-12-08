# Runbook · Guion de la demo (B10)

Recorrido de unos 4 minutos para la propuesta de Upwork. **Antes**, completa `privacidad-de-la-demo.md`. Grabar y publicar es decisión de Vidal.

## 0. Preparación (sin grabar)

1. **El plano de automatización tiene que estar encendido** en el PC y apuntando a producción:

   ```powershell
   docker compose -f docker/compose.dev.yml up -d --build
   ```

   Comprueba que `API_BASE_URL` de `docker/.env` es la URL de Vercel y que los flujos importados en n8n también (`desplegar.md` §1: es el fallo que dejó el sistema una semana sin procesar).
2. **Espacio nuevo** y vacío, idioma Deutsch, nombre «Demo Treuhand AG». Con documentos anteriores, las reglas de duplicado e IBAN darían otros resultados.
3. En ese espacio, «Eingänge (Webhooks)» → «Webhook erstellen», nombre «ERP Abacus». Guarda URL y secreto en la terminal **antes** de grabar; el secreto no debe verse:

   ```powershell
   $env:FP_URL = Read-Host "URL del webhook"
   ```

   ```powershell
   $env:FP_SECRET = Read-Host "Secret"
   ```

4. Limpia la pantalla de la terminal y cierra la tarjeta del secreto en el navegador.
5. **Ensayo completo** en otro espacio de pruebas antes de grabar.

**Ritmo:** con la cola vacía el worker espera hasta 60 s entre consultas (spec 007). Un documento puede tardar hasta un minuto en aparecer en «Prüfung»: corta esa espera en el montaje, no la presentes como instantánea. Tras una subida manual, la pantalla del espacio muestra el avance y el enlace «Jetzt prüfen →» (spec 009).

## 1. Recorrido

| # | Tiempo | Acción | Qué se ve | Qué decir |
|---|---|---|---|---|
| 1 | 0:00 | Panel del espacio | Eingänge, Dokumente, Prüfung | «Las facturas entran solas; una persona decide.» |
| 2 | 0:20 | Terminal: enviar la factura por webhook (comando A) | `202` con el id de ejecución | «Un ERP envía el PDF firmado con HMAC.» |
| 3 | 0:45 | «Ausführungen →» | Ejecución «Abgeschlossen» con sus pasos | «Cada paso queda registrado y se reintenta si falla.» |
| 4 | 1:10 | «Prüfung →» y abrir `MT-1001` | Lieferant, UID, 540.50 CHF, IBAN; **1 Warnung** en el nombre del proveedor | «Lee el texto del PDF con reglas fijas. El nombre lo deduce por posición, así que lo marca como dudoso en lugar de darlo por bueno.» |
| 5 | 1:40 | Comparar con el PDF, categoría «Buchhaltung», «Freigeben» | Documento «Freigegeben» | «Nada se aprueba solo.» |
| 6 | 2:00 | «PDF hochladen»: `demo-iban-cambiado.pdf`; abrirlo en «Prüfung» | **Error:** la IBAN difiere de la última factura del proveedor | «Mismo proveedor, otra cuenta: el patrón típico del fraude. Lo bloquea.» |
| 7 | 2:40 | «Ablehnen» → «Betrugsverdacht» | Documento «Abgelehnt» | «El rechazo y su motivo quedan en el registro.» |
| 8 | 3:00 | «PDF hochladen»: el PDF escaneado | «Kein lesbarer Text» y el aviso al abrirlo | «No finge leer un escaneado: lo dice y lo deja a una persona.» |
| 9 | 3:30 | «CSV herunterladen» | CSV con `MT-1001` | «Lo aprobado sale para la contabilidad.» |
| 10 | 3:45 | «Aktivitätsprotokoll» | Recibido, aprobado, rechazado | «Registro de solo inserción.» |

Archivos:

| Paso | Archivo |
|---|---|
| 2 | `tests/eval/fixtures/demo-factura-valida.pdf` |
| 6 | `tests/eval/fixtures/demo-iban-cambiado.pdf` |
| 8 | `tests/contract/fixtures/factura-escaneada-sin-texto.pdf` |

Comando A:

```powershell
node scripts/send-webhook.mjs $env:FP_URL $env:FP_SECRET tests/eval/fixtures/demo-factura-valida.pdf
```

**Extra, si sobra tiempo:** repetir el comando A. La misma factura entra otra vez y aparece el error de duplicado.

## 2. Cosas que no mostrar

- **La sección «Extraktion mit KI»** ya dice la verdad con el proveedor `local` (no se envía nada a una IA externa). Antes de grabar, comprueba que producción muestra ese texto: llega con el despliegue de este cambio.
- El secreto del webhook, la terminal mientras se pega, n8n y los paneles de Vercel o Supabase (`privacidad-de-la-demo.md` §3).

## 3. Si algo falla durante la grabación

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| El documento se queda en «Empfangen» o «In Warteschlange» más de 2 min | Worker o n8n apagados, o apuntando a local | `docker compose -f docker/compose.dev.yml ps` y revisar `API_BASE_URL` |
| El webhook responde `401` | URL o secreto de otro espacio, o reloj del PC desajustado | Rotar el secreto y repetir la preparación |
| No sale el error de IBAN en el paso 6 | El paso 5 no se hizo en el mismo espacio, o se rechazó la primera factura | Espacio nuevo y repetir en orden |
| Error de duplicado donde no se espera | El espacio ya tenía esas facturas | Espacio nuevo |

## 4. Qué está comprobado y qué no

- **Comprobado en local (2026-12-08):** las dos facturas de demo extraen todos los campos y las reglas puras solo dan el aviso `low_confidence` en el proveedor.
- **Ensayado en producción (Vidal, 2026-12-08):** aviso único en `MT-1001`, aprobación con categoría, error de IBAN cambiado en `MT-1002`, rechazo, CSV solo con `MT-1001`, registro de actividad (con «CSV exportiert») y «Kein lesbarer Text» en el escaneado. **El recorrido del §1 está ensayado.**
- **Al grabar el paso 8:** el detalle del escaneado muestra, además del aviso, 4 errores y 3 avisos porque no hay ningún dato. Detente en el aviso.
- **Sin ensayar:** el error de duplicado (extra) y los tiempos. Para grabar hace falta un espacio nuevo (§0.2).

---
© 2026 VIDAL ECOSYSTEM.
