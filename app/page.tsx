// © 2026 VIDAL ECOSYSTEM
import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-semibold">FlowPilot AI</h1>
      <p className="text-zinc-600">Fase 1 · Núcleo. En construcción.</p>
      <Link href="/panel" className="rounded-md bg-zinc-900 px-4 py-2 text-white">Entrar al panel</Link>
    </main>
  );
}
