// © 2026 VIDAL ECOSYSTEM
// Selección del proveedor de IA (REQ-B3-03). Los de pago llegarán con el OK de gasto (ADR-0009).
import { localProvider } from "@/lib/ai/providers/local";
import { simulatedProvider } from "@/lib/ai/providers/simulated";
import type { AiProvider, ProviderName } from "@/lib/ai/types";

export function providerFor(name: ProviderName): AiProvider {
  if (name === "simulated") return simulatedProvider;
  if (name === "local") return localProvider;
  throw new Error(`Proveedor de IA no implementado: ${name}`);
}
