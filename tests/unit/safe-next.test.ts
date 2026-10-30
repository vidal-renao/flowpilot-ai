// © 2026 VIDAL ECOSYSTEM
import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("safeNext", () => {
  it("acepta rutas internas", () => {
    expect(safeNext("/invitacion?token=abc")).toBe("/invitacion?token=abc");
  });
  it("rechaza destinos externos o raros", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "panel", "/a\r\nb", null, 3]) {
      expect(safeNext(bad)).toBe("/panel");
    }
  });
});
