// © 2026 VIDAL ECOSYSTEM
// Contratos de las rutas de orquestación (spec 002, ADR-0008).
import { z } from "zod";

const attempt = z.number().int().min(1).max(10);
const step = z.enum(["extract", "validate"]);

export const failureCodes = ["extract_failed", "validate_failed", "report_failed"] as const;

export const claimBody = z.strictObject({
  workerId: z.string().regex(/^[\w.-]{1,80}$/),
  limit: z.number().int().min(1).max(20),
});
export const releaseBody = z.strictObject({ attempt });
export const stepBody = z.strictObject({ executionId: z.uuid(), attempt });
export const failedBody = z.strictObject({ attempt, step, code: z.enum(failureCodes) });
export const engineErrorBody = z.strictObject({
  n8nExecutionId: z.string().regex(/^[\w-]{1,64}$/),
  workflowId: z.string().regex(/^[\w-]{1,64}$/),
  node: z.string().regex(/^[\p{L}\p{N} _.-]{1,80}$/u),
});
