// © 2026 VIDAL ECOSYSTEM
// Esqueleto de B2 (ADR-0008 §7): registra el paso y no escribe datos. B3 añade la extracción.
import { NextResponse, type NextRequest } from "next/server";
import { stepBody } from "@/lib/server/orchestration";
import { internal, readServiceRequest, stale } from "@/lib/server/service-route";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const input = await readServiceRequest(request, "n8n", stepBody);
  if (!input.ok) return input.response;
  const { executionId, attempt } = input.data;

  const { data, error } = await createAdminClient().rpc("record_step", {
    p_execution: executionId,
    p_attempt: attempt,
    p_step: "extract",
    p_status: "ok",
    p_duration: 0,
    p_error: null,
  });
  if (error) {
    console.error("[steps] extract failed", { executionId, attempt, code: error.code });
    return internal();
  }
  return data === "stale" ? stale() : NextResponse.json({ recorded: true });
}
