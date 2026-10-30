// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = { title: "Invitación · FlowPilot AI", referrer: "no-referrer" };

export default function InvitationPage({ searchParams }: PageProps<"/invitacion">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <h1 className="text-2xl font-semibold">Invitación a FlowPilot AI</h1>
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <Invitation searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Invitation({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" && /^[0-9a-f]{64}$/.test(raw) ? raw : null;
  if (!token) return <p className="text-red-700">El enlace de invitación no es válido.</p>;

  const user = await getCurrentUser();
  if (!user) {
    const next = `/invitacion?token=${token}`;
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-zinc-600">Entra o crea tu cuenta con el email al que se envió la invitación.</p>
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="rounded-md bg-zinc-900 px-4 py-2 text-white">
          Entrar para aceptar
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <p className="text-zinc-600">Vas a unirte con {user.email ?? "tu cuenta"}.</p>
      <AcceptForm token={token} />
    </div>
  );
}
