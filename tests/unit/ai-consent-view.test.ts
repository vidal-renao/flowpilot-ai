// © 2026 VIDAL ECOSYSTEM
// La sección de IA del espacio dice la verdad sobre el proveedor activo (nDSG, constitución §5).
import { describe, expect, it } from "vitest";
import { aiConsentView, isExternalProvider } from "@/lib/ai/consent";
import de from "@/messages/de.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";

const CONSENT = "2026-11-02T09:00:00.000Z";

describe("isExternalProvider", () => {
  it.each(["openai", "anthropic"] as const)("%s envía el documento fuera", (name) => {
    expect(isExternalProvider(name)).toBe(true);
  });
  it.each(["local", "simulated"] as const)("%s no envía nada a una IA externa", (name) => {
    expect(isExternalProvider(name)).toBe(false);
  });
});

describe("aiConsentView", () => {
  it("proveedor externo sin consentimiento: explica el envío, avisa y ofrece aceptar", () => {
    expect(aiConsentView("openai", null)).toEqual({ explanation: "explicacion", status: "desactivada", action: "aceptar" });
  });

  it("proveedor externo con consentimiento: muestra la fecha y permite retirarlo", () => {
    expect(aiConsentView("anthropic", CONSENT)).toEqual({ explanation: "explicacion", status: "aceptado", action: "retirar" });
  });

  it("proveedor interno sin consentimiento: ni «desactivada» ni botón de aceptar", () => {
    expect(aiConsentView("local", null)).toEqual({ explanation: "sinProveedorExterno", status: null, action: null });
  });

  it("proveedor interno con un consentimiento antiguo: se sigue pudiendo retirar", () => {
    expect(aiConsentView("local", CONSENT)).toEqual({ explanation: "sinProveedorExterno", status: "aceptado", action: "retirar" });
  });
});

describe("textos", () => {
  it.each([
    ["de", de],
    ["en", en],
    ["es", es],
  ])("%s: el texto sin proveedor externo existe y no nombra a ninguno", (_locale, messages) => {
    const text = messages.espacio.ia.sinProveedorExterno;
    expect(text.length).toBeGreaterThan(20);
    expect(text).not.toMatch(/OpenAI|Anthropic/);
  });
});
