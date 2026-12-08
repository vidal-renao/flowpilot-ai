// © 2026 VIDAL ECOSYSTEM
// Genera los PDFs sintéticos de evaluación (spec 006, FP-Q05) a partir de tests/eval/cases.json.
// Sin dependencias: un PDF mínimo con Helvetica y una línea de texto por renglón. Determinista: los
// mismos casos dan los mismos bytes, así que los PDFs versionados se pueden regenerar y comparar.
// Uso: node --disable-warning=ExperimentalWarning scripts/build-eval-fixtures.mts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Case = { id: string; lines: string[] };

const root = process.cwd();
const cases = JSON.parse(readFileSync(join(root, "tests/eval/cases.json"), "utf8")) as Case[];
const outDir = join(root, "tests/eval/fixtures");

/** WinAnsi: Latin-1 para ä, ü, é, °…; el euro es 0x80. Cualquier otro carácter se rechaza. */
function winAnsi(text: string): Buffer {
  const bytes = [...text].map((char) => {
    if (char === "€") return 0x80;
    const code = char.charCodeAt(0);
    if (code > 0xff) throw new Error(`Carácter fuera de WinAnsi: ${char}`);
    return code;
  });
  return Buffer.from(bytes);
}

const escapePdf = (bytes: Buffer): Buffer => {
  const out: number[] = [];
  for (const byte of bytes) {
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out.push(0x5c);
    out.push(byte);
  }
  return Buffer.from(out);
};

function buildPdf(lines: readonly string[]): Buffer {
  const pieces: Buffer[] = [];
  const text: Buffer[] = [Buffer.from("BT\n/F1 10 Tf\n50 800 Td\n16 TL\n", "latin1")];
  for (const line of lines) {
    text.push(Buffer.from("(", "latin1"), escapePdf(winAnsi(line)), Buffer.from(") Tj\nT*\n", "latin1"));
  }
  text.push(Buffer.from("ET", "latin1"));
  const stream = Buffer.concat(text);

  const objects: Buffer[] = [
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "latin1"),
    Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "latin1"),
    Buffer.from(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      "latin1",
    ),
    Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "latin1"),
    Buffer.concat([Buffer.from(`<< /Length ${stream.length} >>\nstream\n`, "latin1"), stream, Buffer.from("\nendstream", "latin1")]),
  ];

  pieces.push(Buffer.from("%PDF-1.4\n", "latin1"));
  const offsets: number[] = [];
  let position = pieces[0]?.length ?? 0;
  objects.forEach((body, index) => {
    offsets.push(position);
    const chunk = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`, "latin1"), body, Buffer.from("\nendobj\n", "latin1")]);
    pieces.push(chunk);
    position += chunk.length;
  });

  const xref = [`xref\n0 ${objects.length + 1}\n`, "0000000000 65535 f \n"];
  for (const offset of offsets) xref.push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  xref.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${position}\n%%EOF\n`);
  pieces.push(Buffer.from(xref.join(""), "latin1"));
  return Buffer.concat(pieces);
}

mkdirSync(outDir, { recursive: true });
for (const item of cases) {
  writeFileSync(join(outDir, `${item.id}.pdf`), buildPdf(item.lines));
  console.log(`tests/eval/fixtures/${item.id}.pdf`);
}
