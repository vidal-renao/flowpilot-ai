// © 2026 VIDAL ECOSYSTEM
// El worker reclama trabajos de la cola (REQ-B2-01).
import { NextResponse, type NextRequest } from "next/server";
import { getServerEnv } from "@/lib/env";
import { claimBody } from "@/lib/server/orchestration";
import { internal, readServiceRequest } from "@/lib/server/service-route";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const input = await readServiceRequest(request, "worker", claimBody);
  if (!input.ok) return input.response;

  const { data, error } = await createAdminClient().rpc("claim_jobs", {
    p_worker: input.data.workerId,
    p_limit: input.data.limit,
    p_lock_seconds: getServerEnv().JOB_LOCK_TIMEOUT_S,
  });
  if (error || !data) {
    console.error("[jobs] claim failed", { code: error?.code });
    return internal();
  }
  return NextResponse.json({
    jobs: data.map((job) => ({ jobId: job.job_id, executionId: job.execution_id, attempt: job.attempt })),
  });
}
