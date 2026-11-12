# Edge Functions de FlowPilot AI

El proyecto Supabase `upuhppsbolpdpaighzfq` (Zúrich) es **compartido** con otras aplicaciones. Toda función
desplegada desde aquí lleva el prefijo `flowpilot-` para no chocar con las de otros proyectos.

Nada se configura a mano en el servidor (constitución §6.1): el código que corre en Supabase es el de esta
carpeta. Si cambias una función, despliega desde aquí y deja constancia en `docs/journal/`.

| Función | Para qué | `verify_jwt` | Estado |
|---|---|---|---|
| `flowpilot-embed` | Convierte un texto en un vector de 384 dimensiones con `gte-small`, el modelo que Supabase ejecuta en su propia infraestructura (ADR-0012, decisión 4) | sí, y además exige la clave de servicio | Desplegada el 2026-11-12, versión 3 |

## `flowpilot-embed`

```
POST /functions/v1/flowpilot-embed
Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>   # exigida: la clave publicable recibe 401
Content-Type: application/json

{ "input": "Muster Elektro AG · Installation Beleuchtung" }
```

Responde `{ "model": "gte-small", "dimensions": 384, "embedding": [...] }`.
Errores: `400 invalid_json`, `400 invalid_input`, `401 unauthorized`, `405 method_not_allowed`, `502 model_error`,
`503 server_misconfigured` (el entorno no trae la clave de servicio).

`verify_jwt` por sí solo acepta la clave publicable, que vive en el navegador: por eso la función
compara además el *bearer* con la clave de servicio, en tiempo constante (hallazgo M-3).

Límites conocidos: `gte-small` está entrenado en inglés y recorta la entrada a 512 tokens. Sobre facturas en
alemán funciona peor que un modelo multilingüe; por eso la sugerencia de categoría usa primero la coincidencia
determinista de proveedor y solo después la similitud.

No se envía nada a terceros y no hay coste por llamada: por eso esta ruta queda fuera del consentimiento de
IA externa del espacio de trabajo.

---
© 2026 VIDAL ECOSYSTEM.
