#!/usr/bin/env node
// © 2026 VIDAL ECOSYSTEM
// Envía un PDF firmado a un webhook de FlowPilot (ADR-0007).
// Uso: node scripts/send-webhook.mjs <url> <secreto> <archivo.pdf>
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

const [url, secret, file] = process.argv.slice(2);
if (!url || !secret || !file) {
  console.error("Uso: node scripts/send-webhook.mjs <url> <secreto> <archivo.pdf>");
  process.exit(2);
}

const body = await readFile(file);
const timestamp = Math.floor(Date.now() / 1000);
const signature = createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest("hex");

const res = await fetch(url, {
  method: "POST",
  headers: {
    "content-type": "application/pdf",
    "x-flowpilot-timestamp": String(timestamp),
    "x-flowpilot-signature": `v1=${signature}`,
    "x-flowpilot-filename": basename(file),
  },
  body,
});
console.log(res.status, await res.text());
// `exitCode` y no `process.exit()`: en Windows, salir con las conexiones de `fetch` aún cerrándose
// aborta Node con «Assertion failed … UV_HANDLE_CLOSING».
process.exitCode = res.ok ? 0 : 1;
