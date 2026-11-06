// © 2026 VIDAL ECOSYSTEM
// n8n avisa de un paso fallido; la política de reintentos vive en `fail_attempt` (ADR-0008).
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { notifyExecutionFailed } from "@/lib/server/notify";
import { failedBody } from "@/lib/server/orchestration";
import { internal, invalid, readServiceRequest, stale } from "@/lib/server/service-route";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/executions/[id]/failed">): Promise<NextResponse> {
  const input = await readServiceRequest(request, "n8n", failedBody);
  if (!input.ok) return input.response;
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return invalid();
  const { attempt, step, code } = input.data;

  const { data, error } = await createAdminClient().rpc("fail_attempt", {
    p_execution: id.data,
    p_attempt: attempt,
    p_step: step,
    p_error: code,
  });
  if (error) {
    console.error("[executions] fail_attempt failed", { executionId: id.data, attempt, code: error.code });
    return internal();
  }
  if (data === "stale") return stale();
  if (data === "failed") await notifyExecutionFailed(id.data, code);
  return NextResponse.json({ result: data });
}
