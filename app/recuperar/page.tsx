// © 2026 VIDAL ECOSYSTEM
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Recuperar contraseña · FlowPilot AI" };

export default function RecoverPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">Recuperar contraseña</h1>
      <Suspense fallback={null}>
        <ResetForm />
      </Suspense>
      <Link href="/login" className="text-sm text-zinc-600 underline">Volver a entrar</Link>
    </main>
  );
}
