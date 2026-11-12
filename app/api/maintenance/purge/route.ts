// © 2026 VIDAL ECOSYSTEM
// Purga por retención (ADR-0005). Token propio (`FLOWPILOT_MAINTENANCE_TOKEN`), distinto del de n8n y del worker.
// Se puede llamar en seco con `{"dryRun": true}` para ver qué se borraría sin borrar nada.
import { NextResponse, type NextRequest } from "next/server";
import { purgeBody, runPurge } from "@/lib/server/retention";
import { internal, readServiceRequest } from "@/lib/server/service-route";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const input = await readServiceRequest(request, "maintenance", purgeBody);
  if (!input.ok) return input.response;

  const result = await runPurge(input.data);
  if (result.status !== "ok") return internal();

  // La purga queda en `audit_log` por espacio. Aquí solo se traza lo que no se pudo borrar.
  if (result.report.storagePending > 0) {
    console.error("[retention] objetos de Storage pendientes", { pending: result.report.storagePending });
  }
  return NextResponse.json(result.report);
}
