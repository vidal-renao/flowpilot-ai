// © 2026 VIDAL ECOSYSTEM
// Selección del proveedor de IA (REQ-B3-03). Los reales llegarán con el OK de gasto (ADR-0009).
import { simulatedProvider } from "@/lib/ai/providers/simulated";
import type { AiProvider, ProviderName } from "@/lib/ai/types";

export function providerFor(name: ProviderName): AiProvider {
  if (name === "simulated") return simulatedProvider;
  throw new Error(`Proveedor de IA no implementado: ${name}`);
}
