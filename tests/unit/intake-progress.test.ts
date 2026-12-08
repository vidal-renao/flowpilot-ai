// © 2026 VIDAL ECOSYSTEM
// Spec 009: la etapa que ve quien sube un PDF sale del estado real de la ejecución.
import { describe, expect, it } from "vitest";
import { isFinished, uploadStage } from "@/lib/intake-progress";

describe("uploadStage (REQ-009-01)", () => {
  it.each([
    ["en_cola", 0, "en_cola"],
    ["en_cola", 1, "reintento"],
    ["en_curso", 1, "procesando"],
    ["completado", 1, "listo"],
    ["fallido", 4, "fallido"],
  ] as const)("%s con %i intentos → %s", (status, attempt, stage) => {
    expect(uploadStage({ status, attempt })).toBe(stage);
  });

  it("solo listo y fallido terminan la consulta", () => {
    expect((["en_cola", "reintento", "procesando", "listo", "fallido"] as const).filter(isFinished)).toEqual([
      "listo",
      "fallido",
    ]);
  });
});
