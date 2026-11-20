// © 2026 VIDAL ECOSYSTEM
// Extracción en el paso extract (REQ-B3-04 a 06 y 08 a 10). Base, Storage y proveedor simulados.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { simulatedProvider } from "@/lib/ai/providers/simulated";
import type { AiProvider } from "@/lib/ai/types";
import { runExtraction, type ExtractionDeps, type ExtractionStore } from "@/lib/server/extraction";

const EXECUTION = "60000000-0000-4000-8000-000000000001";
const DOCUMENT = "60000000-0000-4000-8000-000000000002";
const WS = "60000000-0000-4000-8000-000000000003";
const PDF = new TextEncoder().encode("%PDF-1.7\nfactura de prueba");

type State = {
  execution: { workspaceId: string; documentId: string; status: string; attempt: number } | null;
  stepExists: boolean;
  consent: string | null;
  pdf: Uint8Array | null;
  saveResult: string;
};

function fake(state: State) {
  const calls: Record<string, unknown[]> = {};
  const track = <T>(name: string, value: T) => (arg: unknown) => {
    (calls[name] ??= []).push(arg);
    return Promise.resolve(value);
  };
  const download = vi.fn((path: string) => Promise.resolve(path ? state.pdf : null));
  const store: ExtractionStore = {
    getExecution: async () => state.execution,
    hasExtractStep: async () => state.stepExists,
    getStoragePath: async () => `${WS}/${DOCUMENT}.pdf`,
    getWorkspace: async () => ({ locale: "de", consentAt: state.consent }),
    downloadPdf: download,
    recordAiCall: track("recordAiCall", undefined),
    recordStep: track("recordStep", "recorded"),
    saveExtraction: track("saveExtraction", state.saveResult),
  };
  return { store, calls, download };
}

const base = (): State => ({
  execution: { workspaceId: WS, documentId: DOCUMENT, status: "en_curso", attempt: 1 },
  stepExists: false,
  consent: "2026-10-30T00:00:00Z",
  pdf: PDF,
  saveResult: "recorded",
});

function deps(state: State, provider: AiProvider = simulatedProvider) {
  const f = fake(state);
  const value: ExtractionDeps = { store: f.store, provider, minConfidence: 0.8 };
  return { ...f, deps: value };
}
const input = { executionId: EXECUTION, attempt: 1 };
const first = (calls: Record<string, unknown[]>, name: string): Record<string, unknown> | undefined => {
  const value = calls[name]?.[0];
  return typeof value === "object" && value !== null ? Object.fromEntries(Object.entries(value)) : undefined;
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("camino correcto", () => {
  it("lee el PDF, valida y guarda el borrador con su confianza", async () => {
    const { deps: d, calls, download } = deps(base());
    expect(await runExtraction(input, d)).toEqual({ status: "recorded" });
    expect(download).toHaveBeenCalledWith(`${WS}/${DOCUMENT}.pdf`);
    const saved = first(calls, "saveExtraction");
    expect(saved).toMatchObject({ executionId: EXECUTION, attempt: 1, kind: "factura", confidence: 0.95 });
    expect(saved?.extracted).toMatchObject({ provider: "simulated", model: "simulated-v1", schema_version: 1, doubtful: ["due_date"] });
    expect(JSON.stringify(saved?.extracted)).toMatch(/"SIM-[0-9A-F]{8}"/);
  });

  it("registra la llamada sin texto del documento", async () => {
    const { deps: d, calls } = deps(base());
    await runExtraction(input, d);
    const call = first(calls, "recordAiCall");
    expect(call).toMatchObject({ executionId: EXECUTION, attempt: 1, provider: "simulated", model: "simulated-v1", costUsd: 0, status: "ok", errorCode: null });
    expect(Object.keys(call ?? {}).sort()).toEqual(
      ["attempt", "costUsd", "durationMs", "errorCode", "executionId", "inputTokens", "model", "outputTokens", "provider", "status"].sort(),
    );
  });

  it("el proveedor solo recibe el PDF y el idioma", async () => {
    const extractInvoice = vi.fn(simulatedProvider.extractInvoice);
    const { deps: d } = deps(base(), { name: "simulated", extractInvoice });
    await runExtraction(input, d);
    expect(extractInvoice).toHaveBeenCalledWith(PDF, { locale: "de" });
  });
});

describe("diagnóstico técnico (spec 006)", () => {
  it("documento sin texto: pasa el diagnóstico no_text_layer a saveExtraction", async () => {
    const withoutText: AiProvider = {
      name: "local",
      extractInvoice: async () => ({
        raw: (await simulatedProvider.extractInvoice(PDF, { locale: "de" })).raw,
        usage: { model: "local-rules-v1", inputTokens: 0, outputTokens: 0, costUsd: 0 },
        diagnostic: "no_text_layer",
      }),
    };
    const { deps: d, calls } = deps(base(), withoutText);
    expect(await runExtraction(input, d)).toEqual({ status: "recorded" });
    expect(first(calls, "saveExtraction")).toMatchObject({ diagnostic: "no_text_layer" });
  });

  it("documento con texto: no manda ningún diagnóstico a saveExtraction", async () => {
    const { deps: d, calls } = deps(base());
    await runExtraction(input, d);
    expect(first(calls, "saveExtraction")).toMatchObject({ diagnostic: null });
  });
});

describe("idempotencia e intentos", () => {
  it("si el paso ya existe, no vuelve a llamar a la IA", async () => {
    const extractInvoice = vi.fn(simulatedProvider.extractInvoice);
    const { deps: d } = deps({ ...base(), stepExists: true }, { name: "simulated", extractInvoice });
    expect(await runExtraction(input, d)).toEqual({ status: "duplicate" });
    expect(extractInvoice).not.toHaveBeenCalled();
  });

  it.each([
    ["otro intento", { status: "en_curso", attempt: 2 }],
    ["ejecución no en curso", { status: "en_cola", attempt: 1 }],
  ])("%s: stale sin llamar a la IA", async (_name, change) => {
    const extractInvoice = vi.fn(simulatedProvider.extractInvoice);
    const state = base();
    const execution = { workspaceId: WS, documentId: DOCUMENT, ...change };
    const { deps: d } = deps({ ...state, execution }, { name: "simulated", extractInvoice });
    expect(await runExtraction(input, d)).toEqual({ status: "stale" });
    expect(extractInvoice).not.toHaveBeenCalled();
  });

  it("ejecución desconocida: stale", async () => {
    const { deps: d } = deps({ ...base(), execution: null });
    expect(await runExtraction(input, d)).toEqual({ status: "stale" });
  });

  it("si la base dice stale al guardar, se respeta", async () => {
    const { deps: d } = deps({ ...base(), saveResult: "stale" });
    expect(await runExtraction(input, d)).toEqual({ status: "stale" });
  });
});

describe("fallos", () => {
  it("salida inválida: no guarda nada y registra invalid_output", async () => {
    const broken: AiProvider = {
      name: "simulated",
      extractInvoice: async () => ({ raw: { total_amount: "mucho" }, usage: { model: "simulated-v1", inputTokens: 0, outputTokens: 0, costUsd: 0 } }),
    };
    const { deps: d, calls } = deps(base(), broken);
    expect(await runExtraction(input, d)).toEqual({ status: "error" });
    expect(first(calls, "saveExtraction")).toBeUndefined();
    expect(first(calls, "recordAiCall")).toMatchObject({ status: "invalid_output", errorCode: "schema_mismatch" });
  });

  it("error del proveedor: registra provider_error", async () => {
    const failing: AiProvider = { name: "simulated", extractInvoice: async () => Promise.reject(new Error("Factura de Hans Muster")) };
    const { deps: d, calls } = deps(base(), failing);
    expect(await runExtraction(input, d)).toEqual({ status: "error" });
    expect(first(calls, "recordAiCall")).toMatchObject({ status: "provider_error", errorCode: "provider_failed" });
  });

  it("PDF no disponible en Storage: error sin llamar a la IA", async () => {
    const extractInvoice = vi.fn(simulatedProvider.extractInvoice);
    const { deps: d } = deps({ ...base(), pdf: null }, { name: "simulated", extractInvoice });
    expect(await runExtraction(input, d)).toEqual({ status: "error" });
    expect(extractInvoice).not.toHaveBeenCalled();
  });

  it("los logs solo llevan ids, intento y códigos", async () => {
    const failing: AiProvider = { name: "simulated", extractInvoice: async () => Promise.reject(new Error("Factura de Hans Muster")) };
    const { deps: d } = deps(base(), failing);
    await runExtraction(input, d);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toContain("Hans Muster");
    for (const call of vi.mocked(console.error).mock.calls) {
      expect(Object.keys((call[1] as object) ?? {}).every((k) => ["executionId", "attempt", "code"].includes(k))).toBe(true);
    }
  });
});

describe("consentimiento nDSG", () => {
  const external: AiProvider = { name: "openai", extractInvoice: vi.fn(simulatedProvider.extractInvoice) };

  it("sin consentimiento, un proveedor externo no recibe nada", async () => {
    const { deps: d, calls } = deps({ ...base(), consent: null }, external);
    expect(await runExtraction(input, d)).toEqual({ status: "blocked" });
    expect(external.extractInvoice).not.toHaveBeenCalled();
    expect(first(calls, "recordAiCall")).toMatchObject({ provider: "openai", status: "blocked_no_consent", costUsd: 0 });
    expect(first(calls, "recordStep")).toEqual({ executionId: EXECUTION, attempt: 1 });
    expect(first(calls, "saveExtraction")).toBeUndefined();
  });

  it("el simulado no necesita consentimiento: nada sale de FlowPilot", async () => {
    const { deps: d } = deps({ ...base(), consent: null });
    expect(await runExtraction(input, d)).toEqual({ status: "recorded" });
  });
});
