// © 2026 VIDAL ECOSYSTEM
// Cliente con service_role: SALTA RLS. Solo para ingesta y Storage, tras comprobar firma o permisos.
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";
import type { Database } from "./database.types";

export function createAdminClient() {
  const env = getServerEnv();
  return createClient<Database, "flowpilot">(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    db: { schema: "flowpilot" },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export const DOCUMENTS_BUCKET = "flowpilot-documents";
