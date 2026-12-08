// © 2026 VIDAL ECOSYSTEM
// Consentimiento de IA externa (nDSG, REQ-B3-08, ADR-0012): una sola fuente para decidir qué
// proveedores sacan el documento y qué se le dice al usuario según el proveedor activo.
import type { ProviderName } from "@/lib/ai/types";

/** Proveedores que envían el documento fuera de Suiza y por tanto exigen consentimiento. */
const EXTERNAL_PROVIDERS: ReadonlySet<ProviderName> = new Set<ProviderName>(["openai", "anthropic"]);

export function isExternalProvider(name: ProviderName): boolean {
  return EXTERNAL_PROVIDERS.has(name);
}

/** Claves de `espacio.ia` que debe mostrar la sección de IA del espacio. */
export type AiConsentView = {
  explanation: "explicacion" | "sinProveedorExterno";
  status: "aceptado" | "desactivada" | null;
  action: "aceptar" | "retirar" | null;
};

export function aiConsentView(provider: ProviderName, consentAt: string | null): AiConsentView {
  const external = isExternalProvider(provider);
  const explanation = external ? "explicacion" : "sinProveedorExterno";
  // Un consentimiento ya dado se muestra y se puede retirar siempre, use quien use la app.
  if (consentAt) return { explanation, status: "aceptado", action: "retirar" };
  // Sin proveedor externo no hay nada que consentir ni nada «desactivado».
  return external ? { explanation, status: "desactivada", action: "aceptar" } : { explanation, status: null, action: null };
}
