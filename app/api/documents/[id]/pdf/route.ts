// © 2026 VIDAL ECOSYSTEM
// Abre el PDF con un enlace firmado de 5 minutos. RLS decide si el usuario puede ver el documento.
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient, DOCUMENTS_BUCKET } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/documents/[id]/pdf">): Promise<NextResponse> {
  const { id } = await ctx.params;
  const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!z.uuid().safeParse(id).success) return notFound();
  if (!(await getCurrentUser())) return NextResponse.redirect(new URL("/login", request.url));

  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("storage_path").eq("id", id).maybeSingle();
  if (!doc) return notFound(); // no existe o no eres miembro

  const { data } = await createAdminClient().storage.from(DOCUMENTS_BUCKET).createSignedUrl(doc.storage_path, 300);
  if (!data?.signedUrl) return notFound();
  return NextResponse.redirect(data.signedUrl);
}
