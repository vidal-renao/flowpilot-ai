// © 2026 VIDAL ECOSYSTEM
// B7: de dónde sale el idioma cuando no hay espacio de trabajo.
import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, isLocale, LOCALES, pickLocale, TIME_ZONE } from "@/i18n/locales";

describe("idiomas de la aplicación", () => {
  it("son tres y el alemán es el de por defecto", () => {
    expect(LOCALES).toEqual(["de", "en", "es"]);
    expect(DEFAULT_LOCALE).toBe("de");
  });

  it("la zona horaria no depende del idioma", () => {
    expect(TIME_ZONE).toBe("Europe/Zurich");
  });

  it("isLocale solo acepta los tres idiomas", () => {
    expect(isLocale("de")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
    expect(isLocale(7)).toBe(false);
  });
});

describe("Accept-Language", () => {
  it("sin cabecera, alemán", () => {
    expect(pickLocale(null)).toBe("de");
    expect(pickLocale(undefined)).toBe("de");
    expect(pickLocale("")).toBe("de");
  });

  it("respeta la región: de-CH y es-ES cuentan como de y es", () => {
    expect(pickLocale("de-CH")).toBe("de");
    expect(pickLocale("es-ES,es;q=0.9")).toBe("es");
    expect(pickLocale("en-GB")).toBe("en");
  });

  it("ordena por calidad, no por posición", () => {
    expect(pickLocale("fr;q=0.9,es;q=0.8,de;q=0.5")).toBe("es");
    expect(pickLocale("en;q=0.2,de;q=0.9")).toBe("de");
  });

  it("ignora los idiomas rechazados con q=0", () => {
    expect(pickLocale("es;q=0,en;q=0.5")).toBe("en");
  });

  it("un idioma que no tenemos cae al alemán", () => {
    expect(pickLocale("fr-CH,it;q=0.8")).toBe("de");
    expect(pickLocale("*")).toBe("de");
  });

  it("no se atraganta con una cabecera mal formada", () => {
    expect(pickLocale(",,;q=,")).toBe("de");
    expect(pickLocale("ES")).toBe("es");
  });
});
