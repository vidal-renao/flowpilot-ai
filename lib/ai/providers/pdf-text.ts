// © 2026 VIDAL ECOSYSTEM
// Capa de texto del PDF para el proveedor `local` (B6, ADR-0012).
//
// Dependencia: `pdfjs-dist` (build `legacy` para Node), no `pdf-parse`.
// Motivo: es el paquete oficial de Mozilla, mantenido y con tipos propios; `pdf-parse` envuelve
// un fork antiguo de pdf.js, sin tipos y con lecturas de disco en la carga del módulo. Aquí solo
// se usa la extracción de texto: ni worker, ni red, ni renderizado, ni OCR. Coste 0.
//
// Un PDF escaneado no tiene capa de texto: devuelve [] y el proveedor deja todos los campos a null.
// nDSG (constitución §5.4): esta capa nunca registra el texto ni fragmentos de él.
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

/** Trozo de texto con su posición en la página, en puntos PostScript. */
type Part = { x: number; y: number; str: string };

function numberAt(transform: readonly unknown[], index: number): number | null {
  const value = transform[index];
  return typeof value === "number" ? value : null;
}

/** Agrupa los trozos en líneas por altura (y descendente) y los ordena de izquierda a derecha. */
function toLines(parts: readonly Part[]): string[] {
  const rows = new Map<number, Part[]>();
  for (const part of parts) {
    const key = Math.round(part.y);
    const row = rows.get(key);
    if (row) row.push(part);
    else rows.set(key, [part]);
  }
  return [...rows.entries()]
    .sort(([a], [b]) => b - a)
    .map(([, row]) =>
      row
        .slice()
        .sort((a, b) => a.x - b.x)
        .map((part) => part.str)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter((line) => line.length > 0);
}

/**
 * Líneas de texto del PDF, de arriba abajo. Sin capa de texto devuelve [].
 * Lanza si el PDF no se puede abrir: el proveedor lo trata como documento sin texto.
 */
export async function pdfTextLines(pdf: Uint8Array): Promise<string[]> {
  // Copia propia: pdf.js puede quedarse con el búfer que recibe.
  const task = getDocument({
    data: new Uint8Array(pdf),
    // Solo se quiere el texto: sin fuentes del sistema, sin convertir fuentes y sin avisos en el log.
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    const parts: Part[] = [];
    for (let page = 1; page <= doc.numPages; page += 1) {
      const loaded = await doc.getPage(page);
      const { items } = await loaded.getTextContent();
      for (const item of items) {
        if (!("str" in item) || item.str.trim() === "") continue;
        const x = numberAt(item.transform, 4);
        const y = numberAt(item.transform, 5);
        if (x === null || y === null) continue;
        // Páginas distintas no comparten altura: se separan restando el número de página.
        parts.push({ x, y: y - page * 100_000, str: item.str });
      }
      loaded.cleanup();
    }
    return toLines(parts);
  } finally {
    await task.destroy();
  }
}
