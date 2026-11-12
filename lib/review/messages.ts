// © 2026 VIDAL ECOSYSTEM
// Mensajes claros por regla (REQ-B5-02). El texto vive en `messages/<idioma>.json`, en el
// espacio de nombres `reglas`; aquí solo está el enlace entre una regla y su mensaje.
// Sin valores del documento: el revisor los ve en el formulario.
import type { RuleResult } from "@/lib/validation/schema";

/** Estados de regla que sí tienen mensaje. `ok` no genera texto. */
export type RuleMessageStatus = "warn" | "fail";

/** Busca el texto de `reglas.<code>.<status>` en el idioma activo. */
export type RuleMessageLookup = (code: RuleResult["code"], status: RuleMessageStatus) => string;

export function ruleMessage(rule: RuleResult, lookup: RuleMessageLookup): string {
  return rule.status === "ok" ? "" : lookup(rule.code, rule.status);
}
