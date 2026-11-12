// © 2026 VIDAL ECOSYSTEM
// Server Action de revisión con la categoría contable (B11).
// Lo que se demuestra aquí es el orden y la puerta: la categoría se guarda ANTES de revisar y,
// si la base la rechaza, no se aprueba nada. Los traductores devuelven la clave, así que las
// comprobaciones son sobre la clave del catálogo y no sobre el texto de un idioma.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  WS: "e0000000-0000-4000-8000-0000000000ff",
  DOC: "e0000000-0000-4000-8000-000000000001",
  ACTOR: "e0000000-0000-4000-8000-000000000002",
  calls: [] as string[],
  categoryStatus: "unchanged" as string,
  categoryInput: null as { actorId: string; documentId: string; category: string | null } | null,
  reviewStatus: "saved" as string,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/i18n/server", () => ({ workspaceLocale: async () => "es", browserLocale: async () => "de" }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: h.ACTOR, email: null }) }));

vi.mock("@/lib/server/review", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/review")>();
  return {
    ...actual,
    saveReview: async () => {
      h.calls.push("review");
      return { status: h.reviewStatus } as Awaited<ReturnType<typeof actual.saveReview>>;
    },
  };
});

vi.mock("@/app/(app)/panel/[id]/revision/category", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/(app)/panel/[id]/revision/category")>();
  return {
    ...actual,
    applyCategory: async (input: { actorId: string; documentId: string; category: string | null }) => {
      h.calls.push("category");
      h.categoryInput = input;
      return { status: h.categoryStatus } as Awaited<ReturnType<typeof actual.applyCategory>>;
    },
  };
});

import { reviewAction } from "@/app/(app)/panel/[id]/revision/actions";

function form(extra: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("workspaceId", h.WS);
  data.set("documentId", h.DOC);
  data.set("version", "3");
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return data;
}

beforeEach(() => {
  h.calls = [];
  h.categoryInput = null;
  h.categoryStatus = "unchanged";
  h.reviewStatus = "saved";
});

describe("reviewAction y la categoría contable", () => {
  it("guarda la categoría antes de aprobar", async () => {
    h.categoryStatus = "saved";
    h.reviewStatus = "approved";
    await expect(reviewAction({}, form({ category: "Material", intent: "approve" }))).rejects.toThrow(/REDIRECT/);
    expect(h.calls).toEqual(["category", "review"]);
  });

  it("también al guardar correcciones sin aprobar", async () => {
    h.categoryStatus = "saved";
    expect(await reviewAction({}, form({ category: "Material", intent: "save" }))).toEqual({ saved: true });
    expect(h.calls).toEqual(["category", "review"]);
  });

  it("pasa el actor, el documento y el valor del formulario tal cual", async () => {
    await reviewAction({}, form({ category: "  Fahrzeugkosten  " }));
    expect(h.categoryInput).toEqual({ actorId: h.ACTOR, documentId: h.DOC, category: "  Fahrzeugkosten  " });
  });

  it("un conflicto de la categoría no aprueba nada", async () => {
    h.categoryStatus = "conflict";
    h.reviewStatus = "approved";
    expect(await reviewAction({}, form({ category: "Material", intent: "approve" }))).toEqual({
      error: "errores.categoriaConflicto",
    });
    expect(h.calls).toEqual(["category"]);
  });

  it("si el documento ya no está, tampoco se revisa", async () => {
    h.categoryStatus = "not_found";
    expect(await reviewAction({}, form({ category: "Material", intent: "approve" }))).toEqual({
      error: "errores.noEncontrado",
    });
    expect(h.calls).toEqual(["category"]);
  });

  it("una categoría demasiado larga se para antes de revisar", async () => {
    h.categoryStatus = "too_long";
    expect(await reviewAction({}, form({ category: "x".repeat(61), intent: "approve" }))).toEqual({
      error: "errores.categoriaLarga",
    });
    expect(h.calls).toEqual(["category"]);
  });

  it("sin campo de categoría en el formulario no se toca la categoría guardada", async () => {
    expect(await reviewAction({}, form({ intent: "save" }))).toEqual({ saved: true });
    expect(h.calls).toEqual(["review"]);
    expect(h.categoryInput).toBeNull();
  });

  it("una solicitud sin identificadores no llega ni a la categoría", async () => {
    const data = new FormData();
    data.set("category", "Material");
    expect(await reviewAction({}, data)).toEqual({ error: "errores.solicitud" });
    expect(h.calls).toEqual([]);
  });
});
