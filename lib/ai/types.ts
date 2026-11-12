// © 2026 VIDAL ECOSYSTEM
// Interfaz única para cualquier proveedor de IA (ADR-0003, ADR-0009). El resultado llega sin validar.
import type { Locale } from "@/lib/supabase/database.types";

/** `local` extrae con reglas deterministas en el servidor (B6, ADR-0012): sin red y sin coste. */
export type ProviderName = "simulated" | "local" | "openai" | "anthropic";

/** Lo único que recibe el proveedor además del PDF (REQ-B3-09). */
export type ExtractionContext = { locale: Locale };

export type ProviderUsage = { model: string; inputTokens: number; outputTokens: number; costUsd: number };

export type ProviderResult = { raw: unknown; usage: ProviderUsage };

export interface AiProvider {
  readonly name: ProviderName;
  extractInvoice(pdf: Uint8Array, context: ExtractionContext): Promise<ProviderResult>;
}
