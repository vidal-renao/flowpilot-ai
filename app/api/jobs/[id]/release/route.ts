// © 2026 VIDAL ECOSYSTEM
// n8n no responde: el trabajo vuelve a la cola sin consumir intento (REQ-B2-03).
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { releaseBody } from "@/lib/server/orchestration";
import { internal, invalid, readServiceRequest, stale } from "@/lib/server/service-route";
import { createAdminClient } from "@/lib/supabase/admin";

const jobId = z.coerce.number().int().positive();

export async function POST(request: NextRequest, ctx: RouteContext<"/api/jobs/[id]/release">): Promise<NextResponse> {
  const input = await readServiceRequest(request, "worker", releaseBody);
  if (!input.ok) return input.response;
  const id = jobId.safeParse((await ctx.params).id);
  if (!id.success) return invalid();

  const { data, error } = await createAdminClient().rpc("release_job", { p_job: id.data, p_attempt: input.data.attempt });
  if (error) {
    console.error("[jobs] release failed", { jobId: id.data, code: error.code });
    return internal();
  }
  return data ? NextResponse.json({ released: true }) : stale();
}
