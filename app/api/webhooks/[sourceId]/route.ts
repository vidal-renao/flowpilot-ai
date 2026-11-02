// © 2026 VIDAL ECOSYSTEM
// Entrada de documentos por webhook firmado (ADR-0007). Respuestas genéricas: no dan pistas.
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { ingestPdf, maxBytes } from "@/lib/intake";
import { openSecret } from "@/lib/secrets";
import { createAdminClient } from "@/lib/supabase/admin";
import { FILENAME_HEADER, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifySignature } from "@/lib/webhook/verify";

const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

export async function POST(request: NextRequest, ctx: RouteContext<"/api/webhooks/[sourceId]">): Promise<NextResponse> {
  const { sourceId } = await ctx.params;
  if (!z.uuid().safeParse(sourceId).success) return unauthorized();

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes()) return NextResponse.json({ error: "too_large" }, { status: 413 });

  const env = getServerEnv();
  const admin = createAdminClient();
  const { data: source } = await admin
    .from("sources")
    .select("workspace_id, secret_ciphertext, active")
    .eq("id", sourceId)
    .maybeSingle();
  if (!source || !source.active) return unauthorized();

  const body = new Uint8Array(await request.arrayBuffer());
  if (body.length > maxBytes()) return NextResponse.json({ error: "too_large" }, { status: 413 });

  let secret: string;
  try {
    secret = openSecret(source.secret_ciphertext);
  } catch {
    console.error("[webhook] secret decrypt failed", { sourceId });
    return unauthorized();
  }

  const verified = verifySignature({
    secret,
    timestampHeader: request.headers.get(TIMESTAMP_HEADER),
    signatureHeader: request.headers.get(SIGNATURE_HEADER),
    body,
    nowSeconds: Math.floor(Date.now() / 1000),
    windowSeconds: env.WEBHOOK_TIMESTAMP_WINDOW_S,
  });
  if (!verified.ok) return unauthorized();

  const { data: gate, error: gateError } = await admin.rpc("webhook_gate", {
    p_source: sourceId,
    p_signature_hash: verified.signatureHash,
    p_limit: env.WEBHOOK_RATE_LIMIT_PER_MIN,
  });
  if (gateError) return NextResponse.json({ error: "internal" }, { status: 500 });
  if (gate === "rate_limited") return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { "retry-after": "60" } });
  if (gate !== "ok") return unauthorized();

  const result = await ingestPdf({
    workspaceId: source.workspace_id,
    origin: { sourceId },
    fileName: request.headers.get(FILENAME_HEADER),
    bytes: body,
  });
  if (!result.ok) {
    const status = result.reason === "not_pdf" || result.reason === "empty" ? 415 : result.reason === "too_large" ? 413 : 500;
    return NextResponse.json({ error: result.reason === "forbidden" ? "unauthorized" : result.reason }, { status });
  }
  return NextResponse.json({ executionId: result.executionId, documentId: result.documentId }, { status: 202 });
}
