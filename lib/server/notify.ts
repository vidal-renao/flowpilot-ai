// © 2026 VIDAL ECOSYSTEM
// Avisos de fallo (ADR-0008 §8): solo ids y códigos. Un aviso caído nunca cambia un estado.
import "server-only";
import { getServerEnv } from "@/lib/env";

async function send(text: string): Promise<boolean> {
  const url = getServerEnv().NTFY_URL;
  if (!url) return false;
  try {
    const res = await fetch(url, { method: "POST", body: text, signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function notifyExecutionFailed(executionId: string, code: string): Promise<void> {
  if (!getServerEnv().NTFY_URL) {
    console.error("[notify] ejecución fallida", { executionId, code });
    return;
  }
  if (!(await send(`Ejecución fallida ${executionId} (${code})`))) {
    console.error("[notify] aviso no enviado", { executionId, code });
  }
}

export async function notifyEngineError(n8nExecutionId: string, workflowId: string): Promise<void> {
  await send(`Fallo del motor n8n: ejecución ${n8nExecutionId}, workflow ${workflowId}`);
}
