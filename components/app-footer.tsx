// © 2026 VIDAL ECOSYSTEM
// Pie de todas las pantallas. La versión sale de package.json: no se escribe en dos sitios.
// Sin traducción: son la marca, el producto y un número.
import { version } from "@/package.json";

export function AppFooter() {
  return (
    <footer className="mt-auto px-6 py-4 text-center text-xs text-subtle">
      © 2026 VIDAL ECOSYSTEM · FlowPilot AI <span className="font-mono tabular-nums">v{version}</span>
    </footer>
  );
}
