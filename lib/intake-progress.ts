// © 2026 VIDAL ECOSYSTEM
// Spec 009: etapa de un documento recién subido, a partir de su ejecución.
import type { ExecutionStatus } from "@/lib/supabase/database.types";

export type UploadStage = "en_cola" | "reintento" | "procesando" | "listo" | "fallido";

export const POLL_MS = 3_000;
export const SLOW_AFTER_S = 120;
export const STOP_AFTER_S = 600;

export function uploadStage(execution: { status: ExecutionStatus; attempt: number }): UploadStage {
  switch (execution.status) {
    case "completado":
      return "listo";
    case "fallido":
      return "fallido";
    case "en_curso":
      return "procesando";
    case "en_cola":
      return execution.attempt > 0 ? "reintento" : "en_cola";
  }
}

export function isFinished(stage: UploadStage): boolean {
  return stage === "listo" || stage === "fallido";
}
