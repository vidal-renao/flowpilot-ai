// © 2026 VIDAL ECOSYSTEM
// FlowPilot AI · Edge Function `flowpilot-embed` (ADR-0012, decisión 4).
// Genera el embedding de un texto con el modelo gte-small que Supabase ejecuta aquí mismo:
// sin proveedor externo, sin coste por llamada y sin que el dato salga de la infraestructura.
//
// Solo la llama nuestro servidor: `verify_jwt` deja pasar también la clave publicable, que vive
// en el navegador, así que aquí se exige además la clave de servicio (hallazgo M-3 de la auditoría
// del 2026-11-12). La comparación es en tiempo constante.
// nDSG: no se registra el texto recibido en ningún log.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const MODEL = "gte-small";
const MAX_INPUT = 4000;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const session = new Supabase.ai.Session(MODEL);

function fail(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), { status, headers: { "content-type": "application/json" } });
}

/** Comparación en tiempo constante: una comparación normal filtra la clave por el tiempo de respuesta. */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return fail("method_not_allowed", 405);

  // Falla en alto y claro si el entorno no trae la clave: así un 401 significa siempre
  // «te he rechazado» y nunca «no estoy configurada».
  if (SERVICE_KEY === "") return fail("server_misconfigured", 503);

  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!sameSecret(bearer, SERVICE_KEY)) return fail("unauthorized", 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("invalid_json", 400);
  }

  const input = (body as { input?: unknown } | null)?.input;
  if (typeof input !== "string") return fail("invalid_input", 400);
  const text = input.trim();
  if (text.length === 0 || text.length > MAX_INPUT) return fail("invalid_input", 400);

  try {
    const embedding = await session.run(text, { mean_pool: true, normalize: true });
    if (!Array.isArray(embedding)) return fail("model_error", 502);
    return new Response(JSON.stringify({ model: MODEL, dimensions: embedding.length, embedding }), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  } catch {
    // Sin detalles: el mensaje del motor podría arrastrar el texto de entrada.
    return fail("model_error", 502);
  }
});
