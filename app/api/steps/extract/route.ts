// © 2026 VIDAL ECOSYSTEM
// Paso extract (spec 003): la lógica vive en `lib/server/extraction.ts`. Un 500 hace que n8n avise de `extract_failed`.
import { NextResponse, type NextRequest } from "next/server";
import { runExtraction } from "@/lib/server/extraction";
import { stepBody } from "@/lib/server/orchestration";
import { internal, readServiceRequest, stale } from "@/lib/server/service-route";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const input = await readServiceRequest(request, "n8n", stepBody);
  if (!input.ok) return input.response;

  let status;
  try {
    ({ status } = await runExtraction(input.data));
  } catch {
    console.error("[extract] fallo técnico", { executionId: input.data.executionId, attempt: input.data.attempt });
    return internal();
  }
  if (status === "stale") return stale();
  if (status === "error") return internal();
  return NextResponse.json({ recorded: true, status });
}
