// © 2026 VIDAL ECOSYSTEM
// Destino del enlace de confirmación de Supabase Auth (flujo PKCE).
import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES = new Set<EmailOtpType>(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);

function isOtpType(value: string | null): value is EmailOtpType {
  return value !== null && OTP_TYPES.has(value as EmailOtpType);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const supabase = await createClient();

  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && isOtpType(type)) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }

  const next = safeNext(url.searchParams.get("next"));
  // Si falla, se explica en la página de origen (enlace usado, caducado o abierto en otro navegador).
  const destination = ok ? next : next === "/nueva-contrasena" ? "/recuperar?error=enlace" : "/login?error=enlace";
  return NextResponse.redirect(new URL(destination, request.url));
}
