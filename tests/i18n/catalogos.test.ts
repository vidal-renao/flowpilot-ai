// © 2026 VIDAL ECOSYSTEM
// B7: los tres catálogos tienen que ser intercambiables. Si uno pierde una clave, gana una
// clave que los otros no tienen, cambia los parámetros de un mensaje o se queda sin traducir,
// esto falla.
// `@formatjs/icu-messageformat-parser` entra con next-intl y está fijado en el lockfile: se usa
// solo aquí, para que un mensaje ICU mal escrito falle en CI y no en la cara del revisor.
import { parse } from "@formatjs/icu-messageformat-parser";
import { describe, expect, it } from "vitest";
import { LOCALES } from "@/i18n/locales";
import de from "@/messages/de.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";

type Leaf = string;
type Tree = { [key: string]: Tree | Leaf };

const CATALOGS: Record<string, Tree> = { de, en, es };

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") out.set(path, value);
    else for (const [nested, text] of flatten(value, path)) out.set(nested, text);
  }
  return out;
}

const flat = new Map(Object.entries(CATALOGS).map(([locale, tree]) => [locale, flatten(tree)]));

/** Nombres de los argumentos ICU (`{total}`, `{total, plural, …}`) y de las etiquetas (`<enlace>`). */
function placeholders(message: string): string[] {
  const args = [...message.matchAll(/\{\s*([A-Za-z0-9_]+)\s*(?:,[^{}]*)?[},]/g)].map((m) => m[1] ?? "");
  const tags = [...message.matchAll(/<([A-Za-z0-9_]+)>/g)].map((m) => m[1] ?? "");
  return [...new Set([...args, ...tags])].sort();
}

/**
 * Textos que son iguales en los tres idiomas a propósito: marca, siglas, nombres de los
 * idiomas en su propio idioma y símbolos.
 */
const SAME_ON_PURPOSE = new Set([
  "comun.vacio",
  "comun.volverA",
  "comun.idiomas.de",
  "comun.idiomas.en",
  "comun.idiomas.es",
  "comun.tamano.kb",
  "comun.tamano.mb",
  "comun.duracion.segundos",
  "portada.titulo",
  "espacio.entradas.nombreEjemplo",
  "espacio.entradas.secreto.url",
  "espacio.entradas.secreto.secreto",
  "panel.crear.nombreEjemplo",
  "revision.importe",
  "revision.columnas.total",
  "revisionDoc.pdfTitulo",
  "campos.iban",
  "campos.total_amount",
  "documentos.origen.webhook",
]);

describe("catálogos de mensajes", () => {
  it("hay un catálogo por idioma declarado", () => {
    expect(Object.keys(CATALOGS).sort()).toEqual([...LOCALES].sort());
  });

  it("los tres catálogos tienen exactamente las mismas claves", () => {
    const reference = [...(flat.get("de") ?? new Map()).keys()].sort();
    expect(reference.length).toBeGreaterThan(150);
    for (const locale of LOCALES) {
      expect([...(flat.get(locale) ?? new Map()).keys()].sort(), `claves de ${locale}`).toEqual(reference);
    }
  });

  it("ningún mensaje está vacío", () => {
    for (const locale of LOCALES) {
      for (const [key, text] of flat.get(locale) ?? []) {
        expect(text.trim(), `${locale}.${key}`).not.toBe("");
      }
    }
  });

  it("cada mensaje usa los mismos parámetros en los tres idiomas", () => {
    const reference = flat.get("de") ?? new Map();
    for (const locale of LOCALES) {
      for (const [key, text] of flat.get(locale) ?? []) {
        expect(placeholders(text), `${locale}.${key}`).toEqual(placeholders(reference.get(key) ?? ""));
      }
    }
  });

  it("no queda ninguna clave sin traducir", () => {
    const untranslated: string[] = [];
    for (const [key, german] of flat.get("de") ?? []) {
      if (SAME_ON_PURPOSE.has(key)) continue;
      const english = (flat.get("en") ?? new Map()).get(key);
      const spanish = (flat.get("es") ?? new Map()).get(key);
      if (german === english && german === spanish) untranslated.push(key);
    }
    expect(untranslated).toEqual([]);
  });

  it("la lista de textos iguales a propósito no tiene claves muertas", () => {
    const keys = new Set((flat.get("de") ?? new Map()).keys());
    for (const key of SAME_ON_PURPOSE) expect(keys.has(key), `${key} ya no existe`).toBe(true);
  });

  it("todos los mensajes son ICU válido", () => {
    const malformed: string[] = [];
    for (const locale of LOCALES) {
      for (const [key, text] of flat.get(locale) ?? []) {
        try {
          parse(text);
        } catch {
          malformed.push(`${locale}.${key}`);
        }
      }
    }
    expect(malformed).toEqual([]);
  });

  // B11: la categoría contable se ve en tres pantallas y sus propuestas llevan la fuente.
  it("los tres idiomas tienen las claves de la categoría contable", () => {
    const required = [
      "revisionDoc.categoria.etiqueta",
      "revisionDoc.categoria.ejemplo",
      "revisionDoc.categoria.aviso",
      "revisionDoc.categoria.propuestas",
      "revisionDoc.categoria.usar",
      "revisionDoc.categoria.fuente.proveedor",
      "revisionDoc.categoria.fuente.similitud",
      "revisionDoc.errores.categoriaConflicto",
      "revisionDoc.errores.categoriaLarga",
      "revision.columnas.categoria",
      "documentos.columnas.categoria",
    ];
    for (const locale of LOCALES) {
      const catalog = flat.get(locale) ?? new Map();
      for (const key of required) expect(catalog.get(key)?.trim(), `${locale}.${key}`).toBeTruthy();
    }
  });

  it("la propuesta por similitud dice el parecido y la de proveedor no necesita número", () => {
    for (const locale of LOCALES) {
      const catalog = flat.get(locale) ?? new Map();
      expect(placeholders(catalog.get("revisionDoc.categoria.fuente.similitud") ?? ""), locale).toEqual(["parecido"]);
      expect(placeholders(catalog.get("revisionDoc.categoria.fuente.proveedor") ?? ""), locale).toEqual([]);
      expect(placeholders(catalog.get("revisionDoc.categoria.usar") ?? ""), locale).toEqual(["categoria"]);
      expect(placeholders(catalog.get("revisionDoc.errores.categoriaLarga") ?? ""), locale).toEqual(["maximo"]);
    }
  });

  it("el alemán es de Suiza: nunca ß", () => {
    for (const [key, text] of flat.get("de") ?? []) {
      expect(text.includes("ß"), `de.${key} usa ß`).toBe(false);
    }
  });
});
