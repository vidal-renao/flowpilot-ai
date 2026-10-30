// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { NewPasswordForm } from "./new-password-form";

export const metadata: Metadata = { title: "Nueva contraseña · FlowPilot AI" };

export default function NewPasswordPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">Nueva contraseña</h1>
      <Suspense fallback={<p className="text-zinc-500">Cargando…</p>}>
        <Gate />
      </Suspense>
    </main>
  );
}

async function Gate() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <p className="text-center text-zinc-600">
        El enlace ha caducado o ya se usó. <Link href="/recuperar" className="underline">Pide uno nuevo</Link>.
      </p>
    );
  }
  return (
    <>
      <p className="text-sm text-zinc-600">Cuenta: {user.email ?? user.id}</p>
      <NewPasswordForm />
    </>
  );
}
