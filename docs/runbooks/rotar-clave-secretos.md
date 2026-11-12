# Runbook · Rotar `FLOWPILOT_SECRETS_KEY`

La clave AES-256 con la que se cifran los secretos HMAC de los webhooks (ADR-0007 §1). Está en `.env.local` y en el gestor de contraseñas, nunca en Git.

Rótala cada 12 meses, si sospechas que se ha expuesto, o cuando salga alguien con acceso al `.env.local`.

> **Cómo funciona ahora (rotación con dos claves, sin parada).** Cada texto cifrado lleva su versión (`v1:…`, `v2:…`). La app carga la clave actual (`FLOWPILOT_SECRETS_KEY`, versión `FLOWPILOT_SECRETS_KEY_VERSION`) y, durante la rotación, la anterior (`FLOWPILOT_SECRETS_KEY_PREVIOUS`, versión − 1). Cifra siempre con la actual y descifra con la que indique el texto. Así los webhooks siguen validando mientras vuelves a cifrar.
>
> Pasos resumidos: (1) poner la clave nueva en `FLOWPILOT_SECRETS_KEY`, la vieja en `FLOWPILOT_SECRETS_KEY_PREVIOUS` y `FLOWPILOT_SECRETS_KEY_VERSION=2`; (2) reiniciar; (3) volver a cifrar las filas con el guion de §2, usando `v2` en lugar de `v1` y `secret_key_version: 2`; (4) comprobar §4; (5) cuando todas las filas sean `v2`, quitar `FLOWPILOT_SECRETS_KEY_PREVIOUS`. Los secretos que se creen o roten desde el panel ya salen en `v2`.
>
> El resto del documento describe el método anterior, con parada, que sigue siendo válido si prefieres no dejar dos claves en vivo.

## 0. Antes de empezar

- [ ] Ten la clave actual a mano (gestor de contraseñas). Sin ella **no hay rotación posible**: habría que generar secretos nuevos para todas las fuentes y pedir a cada cliente que los cambie en su sistema.
- [ ] Haz una copia de seguridad de la tabla de fuentes y guárdala fuera del repo:
  ```powershell
  # Solo texto cifrado, nunca secretos en claro.
  # Dashboard de Supabase → SQL Editor → ejecutar y descargar el resultado:
  #   select id, workspace_id, secret_ciphertext, secret_key_version from flowpilot.sources;
  ```
- [ ] Apunta cuántas fuentes activas hay. Al final tiene que cuadrar:
  ```sql
  select count(*) from flowpilot.sources where active;
  ```
- [ ] Para la app (`Ctrl+C` en `npm run dev` o `npm start`). Mientras no hay app, los webhooks entrantes fallan: avisa si hay un cliente enviando.

## 1. Generar la clave nueva

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

32 bytes en base64 (44 caracteres, acaba en `=`). No la pegues en ningún chat ni en ningún archivo del repo. Guárdala en el gestor de contraseñas **junto a la vieja**, marcando cuál es cuál y la fecha.

## 2. Volver a cifrar los secretos ya guardados

Guion de un solo uso. Déjalo **fuera del repo** (por ejemplo `C:\temp\reseal.mjs`) y bórralo al acabar.

```javascript
// Un solo uso: descifra con la clave vieja y vuelve a cifrar con la nueva.
// Ejecutar con: node C:\temp\reseal.mjs
// Variables: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OLD_KEY, NEW_KEY (base64, 32 bytes).
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const key = (b64) => {
  const k = Buffer.from(b64, "base64");
  if (k.length !== 32) throw new Error("La clave debe tener 32 bytes en base64");
  return k;
};
const OLD = key(process.env.OLD_KEY), NEW = key(process.env.NEW_KEY);

function decrypt(payload, k) {
  const m = /^v(\d{1,4}):([A-Za-z0-9+/=]+)$/.exec(payload);
  if (!m) throw new Error("Formato no válido");
  const raw = Buffer.from(m[2], "base64");
  const d = createDecipheriv("aes-256-gcm", k, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(raw.length - 16));
  return Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString("utf8");
}
function encrypt(plain, k) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  // Se mantiene la etiqueta v1: `lib/secrets.ts` solo conoce la versión 1.
  return `v1:${Buffer.concat([iv, body, c.getAuthTag()]).toString("base64")}`;
}

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  db: { schema: "flowpilot" },
  auth: { persistSession: false },
});

const { data, error } = await db.from("sources").select("id, secret_ciphertext");
if (error) throw error;

let ok = 0;
for (const row of data) {
  const plain = decrypt(row.secret_ciphertext, OLD);     // falla fuerte si la clave vieja no es la correcta
  const next = encrypt(plain, NEW);
  if (decrypt(next, NEW) !== plain) throw new Error(`No cuadra al releer: ${row.id}`);
  const up = await db.from("sources").update({ secret_ciphertext: next, secret_key_version: 1 }).eq("id", row.id);
  if (up.error) throw up.error;
  ok += 1;
  console.log(`ok ${row.id}`);   // solo el id, nunca el secreto
}
console.log(`Vueltos a cifrar: ${ok} de ${data.length}`);
```

Reglas del paso 2:
- Si una fila falla, **para**. El guion no deja a medias las que ya ha hecho, pero no sigas con el resto hasta saber por qué.
- Si falla la **primera**, casi siempre es que `OLD_KEY` no es la clave con la que se cifró: comprueba el gestor de contraseñas antes de tocar nada más.
- El guion nunca escribe un secreto en la pantalla ni en un archivo: solo ids.

## 3. Cambiar la variable

1. En `.env.local`, sustituye `FLOWPILOT_SECRETS_KEY` por la clave nueva.
2. Arranca la app: `npm run build` y `npm start` (o `npm run dev`).
3. Si la app **no arranca** con «Variables de entorno inválidas o ausentes: FLOWPILOT_SECRETS_KEY», la clave no tiene 32 bytes en base64: vuelve al paso 1.

## 4. Comprobar

- [ ] La lista de fuentes se abre en `/panel/[id]` sin error.
- [ ] Manda un documento de prueba firmado con el secreto de una fuente:
  ```powershell
  node scripts/send-webhook.mjs http://localhost:3100/api/webhooks/<sourceId> <secreto> tests/contract/fixtures/factura-chf.pdf
  ```
  Tiene que responder `202` con un `executionId`. Un `401` significa que el secreto de esa fuente no se descifra: **no borres nada**, ve al paso 6.
- [ ] El documento llega a `revision` (bandeja `/panel/[id]/revision`).
- [ ] Repite la prueba con una fuente de **cada** espacio que tenga webhooks activos.

## 5. Cerrar

- [ ] Borra el guion del paso 2 y cualquier archivo con las claves.
- [ ] En el gestor de contraseñas, marca la clave vieja como retirada con la fecha. **No la borres** hasta que lleves una semana sin incidencias: es lo único que permite recuperar un texto cifrado antiguo de una copia de seguridad.
- [ ] Entrada en `docs/journal/AAAA-MM-DD.md`: qué se rotó, cuándo, cuántas fuentes se volvieron a cifrar. **Nunca el valor.**

## 6. Si algo sale mal

| Síntoma | Qué pasa | Qué hacer |
|---|---|---|
| El guion falla en la primera fila | `OLD_KEY` no es la clave buena | Recupera la clave correcta. Si no existe, ve a «sin la clave vieja» |
| El guion falla a mitad | Unas filas están con la clave nueva y otras con la vieja | Vuelve a ejecutarlo **con la clave vieja como `OLD_KEY`**: las ya convertidas fallarán al descifrar. Mejor: pon la clave vieja otra vez en `.env.local` y cambia el guion para que intente primero con la nueva y luego con la vieja (`try/catch` alrededor de `decrypt`) |
| Webhook responde `401` tras rotar | El secreto de esa fuente no se descifra | Rota el secreto de esa fuente (§5 de abajo) y avisa al cliente |
| La app no arranca | La variable no es base64 de 32 bytes | Genera otra con el paso 1 |

### Sin la clave vieja

No hay forma de recuperar los secretos. Hay que generar secretos nuevos y avisar a cada cliente:

1. Pon la clave nueva en `.env.local` y arranca la app.
2. En `/panel/[id]`, para cada fuente, «Rotar secreto». **El secreto se muestra una sola vez** (ADR-0007 §1): cópialo y mándaselo al cliente por un canal seguro, nunca por correo en claro.
3. Hasta que el cliente lo cambie en su sistema, sus webhooks devolverán `401`. La subida manual en `/panel/[id]` sigue funcionando: úsala como plan B.

### Rotar el secreto de una sola fuente (§5)

Esto no exige rotar la clave: es el caso normal cuando un cliente sospecha que su secreto se ha filtrado.

1. `/panel/[id]` → la fuente → «Nuevo secreto».
2. Cópialo y mándaselo al cliente. El anterior deja de valer en el acto.
3. Comprueba con `scripts/send-webhook.mjs` usando el secreto nuevo.
4. Entrada en el journal: qué fuente y cuándo, sin el valor.

---
© 2026 VIDAL ECOSYSTEM.
