// © 2026 VIDAL ECOSYSTEM
// Paso validate (spec 004): la lógica vive en `lib/server/validation.ts`. En B4 todo termina en revisión.
import { NextResponse, type NextRequest } from "next/server";
import { stepBody } from "@/lib/server/orchestration";
import { internal, readServiceRequest, stale } from "@/lib/server/service-route";
import { runValidation } from "@/lib/server/validation";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const input = await readServiceRequest(request, "n8n", stepBody);
  if (!input.ok) return input.response;

  let status;
  try {
    ({ status } = await runValidation(input.data));
  } catch {
    console.error("[validate] fallo técnico", { executionId: input.data.executionId, attempt: input.data.attempt });
    return internal();
  }
  if (status === "stale") return stale();
  if (status === "error") return internal();
  return NextResponse.json({ next: "review" });
}
