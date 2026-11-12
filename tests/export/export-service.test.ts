// © 2026 VIDAL ECOSYSTEM
// Servicio de exportación (spec 005, REQ-B5-10, 11). Base simulada con una interfaz propia.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildExport, type ExportStore } from "@/lib/server/exports";
import type { Json } from "@/lib/supabase/database.types";

const WS = "a0000000-0000-4000-8000-0000000000ff";
const ACTOR = "a0000000-0000-4000-8000-000000000002";
const DOC = "a0000000-0000-4000-8000-000000000001";

const sure = (value: Json) => ({ value, confidence: 0.95 });
const draft: Json = {
  supplier_name: sure("Muster Elektro AG"),
  supplier_vat_id: sure("CHE-109.322.551 MWST"),
  invoice_number: sure("2026-0417"),
  invoice_date: sure("2026-11-02"),
  due_date: sure("2026-12-02"),
  currency: sure("CHF"),
  net_amount: sure(1000),
  vat_rate: sure(8.1),
  vat_amount: sure(81),
  total_amount: sure(1081),
  iban: sure("CH9300762011623852957"),
  lines: sure([]),
  provider: "simulated",
};

type Opts = {
  workspace?: { id: string; name: string } | null;
  canExport?: boolean;
  docs?: {
    id: string;
    original_name: string;
    extracted: Json | null;
    reviewed: Json | null;
    reviewed_at: string | null;
    category: string | null;
  }[];
};

function fake(opts: Opts = {}) {
  const marked: { actorId: string; workspaceId: string; ids: string[] }[] = [];
  const listed: boolean[] = [];
  const store: ExportStore = {
    getWorkspace: async () => (opts.workspace === undefined ? { id: WS, name: "Sanitär Beispiel GmbH" } : opts.workspace),
    canExport: async () => opts.canExport ?? true,
    listApproved: async (_ws, includeExported) => {
      listed.push(includeExported);
      return (
        opts.docs ?? [
          {
            id: DOC,
            original_name: "factura.pdf",
            extracted: draft,
            reviewed: null,
            reviewed_at: "2026-11-09T18:07:28.494Z",
            category: "Material",
          },
        ]
      );
    },
    markExported: async (a) => {
      marked.push(a);
      return a.ids.length;
    },
  };
  return { store, marked, listed };
}

const run = (o: Opts = {}, includeExported = false) => {
  const f = fake(o);
  return buildExport({ actorId: ACTOR, workspaceId: WS, includeExported }, f.store).then((r) => ({ ...f, result: r }));
};

describe("buildExport", () => {
  it("genera el CSV, lo nombra y marca los documentos", async () => {
    const { result, marked } = await run();
    if (result.status !== "ok") throw new Error(result.status);
    expect(result.count).toBe(1);
    expect(result.fileName).toMatch(/^flowpilot-sanitar-beispiel-gmbh-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(result.csv).toContain("Muster Elektro AG");
    expect(result.csv).toContain("1081.00");
    expect(marked).toEqual([{ actorId: ACTOR, workspaceId: WS, ids: [DOC] }]);
  });

  // B11: la categoría la decide la persona en la revisión y viaja en la última columna.
  it("lleva la categoría contable del documento al CSV", async () => {
    const { result } = await run({
      docs: [
        { id: DOC, original_name: "f.pdf", extracted: draft, reviewed: null, reviewed_at: null, category: "Fahrzeugkosten" },
      ],
    });
    if (result.status !== "ok") throw new Error(result.status);
    expect(result.csv.trimEnd().split("\r\n").at(-1)?.endsWith(";Fahrzeugkosten")).toBe(true);
  });

  it("sin categoría deja la última celda vacía", async () => {
    const { result } = await run({
      docs: [{ id: DOC, original_name: "f.pdf", extracted: draft, reviewed: null, reviewed_at: null, category: null }],
    });
    if (result.status !== "ok") throw new Error(result.status);
    expect(result.csv.trimEnd().split("\r\n").at(-1)?.endsWith(";")).toBe(true);
  });

  it("exporta la corrección humana, no el borrador", async () => {
    const reviewed: Json = { ...(draft as object), supplier_name: { value: "Corregido AG", confidence: 1 } } as Json;
    const { result } = await run({
      docs: [{ id: DOC, original_name: "f.pdf", extracted: draft, reviewed, reviewed_at: null, category: null }],
    });
    if (result.status !== "ok") throw new Error(result.status);
    expect(result.csv).toContain("Corregido AG");
    expect(result.csv).not.toContain("Muster Elektro AG");
  });

  it("sin permiso de exportación no genera nada", async () => {
    const { result, marked } = await run({ canExport: false });
    expect(result.status).toBe("forbidden");
    expect(marked).toEqual([]);
  });

  it("un espacio que no se ve no existe", async () => {
    expect((await run({ workspace: null })).result.status).toBe("not_found");
  });

  it("sin documentos aprobados no marca ni descarga", async () => {
    const { result, marked } = await run({ docs: [] });
    expect(result.status).toBe("empty");
    expect(marked).toEqual([]);
  });

  it("por defecto solo lo no exportado; con todos incluye lo ya exportado", async () => {
    expect((await run()).listed).toEqual([false]);
    expect((await run({}, true)).listed).toEqual([true]);
  });
});
