// © 2026 VIDAL ECOSYSTEM
// Proveedor simulado (ADR-0009): factura ficticia determinista, sin red y sin coste.
// No lee el contenido del PDF: solo sirve para probar el flujo, nunca la calidad de extracción.
import { createHash } from "node:crypto";
import type { AiProvider } from "@/lib/ai/types";

const MODEL = "simulated-v1";

function pick(hash: string, from: number, length: number): number {
  return Number.parseInt(hash.slice(from, from + length), 16);
}

function isoDate(daysAfterNewYear: number): string {
  return new Date(Date.UTC(2026, 0, 1 + daysAfterNewYear)).toISOString().slice(0, 10);
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export const simulatedProvider: AiProvider = {
  name: "simulated",
  async extractInvoice(pdf) {
    const hash = createHash("sha256").update(pdf).digest("hex");
    const day = pick(hash, 0, 4) % 300;
    const net = round2(50 + (pick(hash, 4, 6) % 500_000) / 100);
    const vat = round2((net * 8.1) / 100);
    const sure = (value: unknown) => ({ value, confidence: 0.95 });

    return {
      raw: {
        supplier_name: sure("Muster Lieferant AG (simulado)"),
        supplier_vat_id: sure("CHE-123.456.789 MWST"),
        invoice_number: sure(`SIM-${hash.slice(0, 8).toUpperCase()}`),
        invoice_date: sure(isoDate(day)),
        // Confianza baja a propósito: ejercita el camino de campo dudoso.
        due_date: { value: isoDate(day + 30), confidence: 0.6 },
        currency: sure("CHF"),
        net_amount: sure(net),
        vat_rate: sure(8.1),
        vat_amount: sure(vat),
        total_amount: sure(round2(net + vat)),
        iban: sure("CH9300762011623852957"),
        lines: sure([{ description: "Servicio simulado", quantity: 1, amount: net }]),
      },
      usage: { model: MODEL, inputTokens: 0, outputTokens: 0, costUsd: 0 },
    };
  },
};
