// © 2026 VIDAL ECOSYSTEM
// B7: ninguna pantalla puede llevar texto en español incrustado. Todo lo que ve el usuario
// sale de `messages/<idioma>.json`.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));

/** Pantallas y componentes de interfaz. `app/api` son endpoints, no interfaz. */
const ROOTS = ["app"];
const SKIP = [join("app", "api")];
const EXTRA_FILES = [join("lib", "review", "messages.ts")];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (SKIP.some((skip) => relative(root, full).startsWith(skip))) continue;
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

/** Quita comentarios: ahí el español es la lengua del proyecto y debe seguir estando. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

/** Letras y signos que solo aparecen en texto español. */
const SPANISH_CHARS = /[áéíóúÁÉÍÓÚñÑ¿¡]/;

/** Palabras de interfaz en español sin acentos, que el detector de letras no vería. */
const SPANISH_WORDS = [
  "Guardar",
  "Aceptar",
  "Rechazar",
  "Entrar",
  "Salir",
  "Copiar",
  "Copiado",
  "Enviar",
  "Cargando",
  "Creando",
  "Idioma",
  "Miembros",
  "Propietario",
  "Revisor",
  "Proveedor",
  "Moneda",
  "Vencimiento",
  "Duplicado",
  "Recibido",
  "Motivo",
];

const files = [...ROOTS.flatMap((dir) => walk(join(root, dir))), ...EXTRA_FILES.map((file) => join(root, file))];

describe("pantallas sin español incrustado", () => {
  it("encuentra las pantallas", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("ningún archivo de interfaz lleva letras ni signos del español fuera de los comentarios", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const code = stripComments(readFileSync(file, "utf8"));
      for (const [index, line] of code.split("\n").entries()) {
        if (SPANISH_CHARS.test(line)) offenders.push(`${relative(root, file)}:${index + 1} ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("ningún archivo de interfaz lleva palabras de interfaz en español", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const code = stripComments(readFileSync(file, "utf8"));
      for (const word of SPANISH_WORDS) {
        if (new RegExp(`\\b${word}\\b`).test(code)) offenders.push(`${relative(root, file)}: ${word}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
