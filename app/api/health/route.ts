// © 2026 VIDAL ECOSYSTEM
import { connection } from "next/server";

export async function GET(): Promise<Response> {
  await connection();
  return Response.json({ status: "ok", service: "flowpilot-ai", time: new Date().toISOString() });
}
