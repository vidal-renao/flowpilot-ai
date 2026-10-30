// © 2026 VIDAL ECOSYSTEM
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getPublicEnv } from "@/lib/env";
import type { Database } from "./database.types";

/** Cliente Supabase con la sesión del usuario (RLS aplica). Solo servidor. */
export async function createClient() {
  // Todo lo que hable con Supabase se resuelve en el momento de la petición: el cliente
  // usa la hora actual (caducidad del JWT) y Next 16 no permite eso al prerenderizar.
  await connection();
  const env = getPublicEnv();
  const cookieStore = await cookies();
  return createServerClient<Database, "flowpilot">(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    db: { schema: "flowpilot" },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Llamado desde un Server Component: el proxy ya refresca la sesión.
        }
      },
    },
  });
}
