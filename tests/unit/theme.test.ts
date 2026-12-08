// © 2026 VIDAL ECOSYSTEM
// Tema claro/oscuro: los colores salen de tokens y cada par texto/fondo cumple WCAG AA (4,5:1).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");

function tokens(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1] ?? "", m[2] ?? ""]));
}
const darkStart = css.indexOf("prefers-color-scheme: dark");
const light = tokens(css.slice(0, darkStart));
const dark = { ...light, ...tokens(css.slice(darkStart)) };

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const PAIRS: [string, string][] = [
  ["foreground", "background"],
  ["foreground", "surface"],
  ["foreground", "surface-muted"],
  ["muted", "background"],
  ["muted", "surface"],
  ["subtle", "background"],
  ["primary-fg", "primary"],
  ["success-fg", "background"],
  ["success-fg", "success-bg"],
  ["success-fg", "success-strong"],
  ["foreground", "success-bg"],
  ["foreground", "success-strong"],
  ["warn-fg", "background"],
  ["warn-fg", "warn-bg"],
  ["foreground", "warn-strong"],
  ["danger-fg", "background"],
  ["danger-fg", "danger-bg"],
  ["foreground", "danger-strong"],
  ["foreground", "info-strong"],
];

describe.each([
  ["claro", light],
  ["oscuro", dark],
])("tema %s", (_name, theme) => {
  it.each(PAIRS)("%s sobre %s ≥ 4,5:1", (fg, bg) => {
    expect(theme[fg], fg).toBeDefined();
    expect(theme[bg], bg).toBeDefined();
    expect(contrast(theme[fg] ?? "", theme[bg] ?? "")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("pantallas", () => {
  it("ninguna usa colores fijos de Tailwind que no cambien con el tema", () => {
    const files = ["app", "components"].flatMap((dir) =>
      readdirSync(join(process.cwd(), dir), { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => join(process.cwd(), dir, f)),
    );
    const fixed = /\b(?:bg|text|border|divide)-(?:white|black|(?:zinc|sky|amber|red)-\d{2,3}|emerald-(?:50|100|300|800|900))\b/g;
    // `text-white` solo vale sobre el verde sólido del botón de aprobar, que es igual en ambos temas.
    const offenders = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line) => (line.match(fixed) ?? []).filter((c) => !(c === "text-white" && line.includes("bg-emerald-700")))),
    );
    expect(offenders).toEqual([]);
  });
});
