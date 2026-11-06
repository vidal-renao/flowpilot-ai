// © 2026 VIDAL ECOSYSTEM
// Fallo del motor n8n sin ejecución de FlowPilot asociada (REQ-B2-13). No cambia estados:
// el bloqueo caducado recupera el trabajo. Solo se aceptan ids, nunca `execution.error`.
import { NextResponse, type NextRequest } from "next/server";
import { notifyEngineError } from "@/lib/server/notify";
import { engineErrorBody } from "@/lib/server/orchestration";
import { readServiceRequest } from "@/lib/server/service-route";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const input = await readServiceRequest(request, "n8n", engineErrorBody);
  if (!input.ok) return input.response;

  console.error("[engine-error]", input.data);
  await notifyEngineError(input.data.n8nExecutionId, input.data.workflowId);
  return NextResponse.json({ recorded: true });
}
