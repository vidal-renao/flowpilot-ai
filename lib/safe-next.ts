// © 2026 VIDAL ECOSYSTEM
/** Devuelve una ruta interna segura para redirigir tras el login, o el valor por defecto. */
export function safeNext(value: unknown, fallback = "/panel"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (value.length > 512 || /[\r\n]/.test(value)) return fallback;
  return value;
}
