// © 2026 VIDAL ECOSYSTEM
// Interfaz única para cualquier proveedor de IA (ADR-0003, ADR-0009). El resultado llega sin validar.
import type { Locale } from "@/lib/supabase/database.types";

/** `local` extrae con reglas deterministas en el servidor (B6, ADR-0012): sin red y sin coste. */
export type ProviderName = "simulated" | "local" | "openai" | "anthropic";

/** Lo único que recibe el proveedor además del PDF (REQ-B3-09). */
export type ExtractionContext = { locale: Locale };

export type ProviderUsage = { model: string; inputTokens: number; outputTokens: number; costUsd: number };

/**
 * Diagnóstico técnico del intento de extracción (spec 006, decisión de Vidal 2026-11-20).
 * `no_text_layer`: el PDF se abrió sin problema pero no tiene capa de texto (p. ej. un escaneado).
 * Un fallo real al abrir el PDF no se representa aquí: el proveedor lanza y `runExtraction` ya lo
 * trata como `provider_error` (reintento automático, REQ-B5-09).
 */
export type ExtractionDiagnostic = "no_text_layer";

export type ProviderResult = { raw: unknown; usage: ProviderUsage; diagnostic?: ExtractionDiagnostic };

export interface AiProvider {
  readonly name: ProviderName;
  extractInvoice(pdf: Uint8Array, context: ExtractionContext): Promise<ProviderResult>;
}
