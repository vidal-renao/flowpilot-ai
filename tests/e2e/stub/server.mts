// © 2026 VIDAL ECOSYSTEM
// Arranque del doble de Supabase. Lo lanza `playwright.config.ts` como primer `webServer`.
// Node 22 ejecuta TypeScript directamente; no hace falta compilar nada.
import { STUB_PORT } from "./puertos.mts";
import { startStub, SUMMARY } from "./supabase-stub.mts";

const port = Number(process.env.FLOWPILOT_STUB_PORT ?? String(STUB_PORT));

startStub(port)
  .then(() => {
    console.log(`[doble-supabase] escuchando en http://127.0.0.1:${port}`);
    console.log(`[doble-supabase] espacio ${SUMMARY.workspace} · usuario ${SUMMARY.user} · ${SUMMARY.documents} documentos`);
  })
  .catch((error: unknown) => {
    console.error("[doble-supabase] no arrancó", error);
    process.exit(1);
  });
