import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Diagnóstico 2026-11-20: empaquetado (Next en Vercel) rompe el "fake worker" interno de
  // pdfjs-dist — intenta importar pdf.worker.mjs desde una ruta que el build no incluye
  // ("Setting up fake worker failed: Cannot find module '.../pdf.worker.mjs'"). Al dejarlo
  // fuera del empaquetado, Next lo sirve desde node_modules tal cual, como en local.
  serverExternalPackages: ["pdfjs-dist"],
  // El fichero anterior ya resuelve la ruta correcta, pero el rastreo de Next (nft) no detecta
  // la importación dinámica interna de pdfjs-dist (su "fake worker") y la deja fuera del paquete
  // que sube a Vercel ("Cannot find module '.../pdfjs-dist/legacy/build/pdf.worker.mjs'" incluso
  // con la ruta ya correcta). Hay que decírselo explícitamente.
  outputFileTracingIncludes: {
    "/api/steps/extract": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
  },
  experimental: {
    // Subida manual de PDF (ADR-0007). En Vercel el cuerpo de una función no puede pasar de
    // 4,5 MB: allí se limita a 4 MB más el margen de multipart. En local se mantienen los 10 MB.
    serverActions: { bodySizeLimit: process.env.VERCEL ? "4.4mb" : "11mb" },
    // Diagnóstico 2026-11-23 (pendiente "npm run dev recarga de más" en el PC de Vidal, abierto
    // desde el 2026-11-09): bug conocido de Turbopack en Next 16.4.x — al reiniciar `next dev`
    // con una pestaña del navegador ya abierta, la primera suscripción HMR puede recibir un
    // mensaje `restart` en vez de `issues`, el navegador recarga, se vuelve a suscribir, recibe
    // otro `restart`, y así en bucle (vercel/next.js#100267; fix en curso en el PR #100291,
    // aún no publicado en una versión estable). Desactivar la caché de sistema de archivos de
    // Turbopack en dev evita el disparador del bucle, según el propio hilo del bug. Solo afecta
    // a `next dev`; no toca `next build`/`next start` ni producción.
    turbopackFileSystemCacheForDev: false,
  },
  // Cabeceras de seguridad en todas las respuestas (hallazgo M-5 de la auditoría del 2026-11-12).
  // No se define `script-src`: Next inyecta scripts propios y una política mal puesta rompería la app
  // en silencio. Lo que sí se cierra es el marcado de la aplicación en sitios de terceros.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
