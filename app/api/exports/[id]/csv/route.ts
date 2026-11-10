// © 2026 VIDAL ECOSYSTEM
// Descarga del CSV de lo aprobado (spec 005, REQ-B5-10 y 11). Propietario y editor.
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { CSV_CONTENT_TYPE } from "@/lib/export/csv";
import { buildExport } from "@/lib/server/exports";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/exports/[id]/csv">): Promise<NextResponse> {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  const result = await buildExport({
    actorId: user.id,
    workspaceId: id,
    includeExported: request.nextUrl.searchParams.get("todos") === "1",
  });

  switch (result.status) {
    case "not_found":
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    case "forbidden":
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    case "empty":
      return NextResponse.json({ error: "empty" }, { status: 409 });
    case "ok":
      return new NextResponse(result.csv, {
        headers: {
          "content-type": CSV_CONTENT_TYPE,
          "content-disposition": `attachment; filename="${result.fileName}"`,
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
  }
}
