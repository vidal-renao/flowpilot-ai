// © 2026 VIDAL ECOSYSTEM
// Borde común de las rutas de n8n y del worker: autenticar, validar con Zod y responder sin detalles.
import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { isAuthorized, type ServiceConsumer } from "@/lib/server/service-auth";

export const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
export const invalid = () => NextResponse.json({ error: "invalid" }, { status: 400 });
export const stale = () => NextResponse.json({ error: "stale" }, { status: 409 });
export const internal = () => NextResponse.json({ error: "internal" }, { status: 500 });

type Parsed<T> = { ok: true; data: T } | { ok: false; response: NextResponse };

export async function readServiceRequest<T extends z.ZodType>(
  request: NextRequest,
  consumer: ServiceConsumer,
  schema: T,
): Promise<Parsed<z.infer<T>>> {
  if (!isAuthorized(request.headers.get("authorization"), consumer, getServerEnv())) {
    return { ok: false, response: unauthorized() };
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, response: invalid() };
  }
  const parsed = schema.safeParse(body);
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, response: invalid() };
}
