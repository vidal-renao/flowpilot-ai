// © 2026 VIDAL ECOSYSTEM
// Esqueleto de B2 (ADR-0008 §7): sin reglas todavía, todo va a revisión. B4 añade la validación.
import { NextResponse, type NextRequest } from "next/server";
import { stepBody } from "@/lib/server/orchestration";
import { internal, readServiceRequest, stale } from "@/lib/server/service-route";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const input = await readServiceRequest(request, "n8n", stepBody);
  if (!input.ok) return input.response;
  const { executionId, attempt } = input.data;

  const { data, error } = await createAdminClient().rpc("finish_for_review", {
    p_execution: executionId,
    p_attempt: attempt,
    p_duration: 0,
  });
  if (error) {
    console.error("[steps] validate failed", { executionId, attempt, code: error.code });
    return internal();
  }
  return data === "finished" || data === "duplicate" ? NextResponse.json({ next: "review" }) : stale();
}
