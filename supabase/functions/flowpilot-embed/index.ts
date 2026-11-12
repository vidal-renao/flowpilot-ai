// © 2026 VIDAL ECOSYSTEM
// FlowPilot AI · Edge Function `flowpilot-embed` (ADR-0012, decisión 4).
// Genera el embedding de un texto con el modelo gte-small que Supabase ejecuta aquí mismo:
// sin proveedor externo, sin coste por llamada y sin que el dato salga de la infraestructura.
// nDSG: no se registra el texto recibido en ningún log.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const MODEL = "gte-small";
const MAX_INPUT = 4000;
const session = new Supabase.ai.Session(MODEL);

function fail(error: string, status: number): Response {
  return new Response(JSON.stringify({ error }), { status, headers: { "content-type": "application/json" } });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return fail("method_not_allowed", 405);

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
