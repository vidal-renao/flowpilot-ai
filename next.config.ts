import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Subida manual de PDF (ADR-0007). En Vercel el cuerpo de una función no puede pasar de
    // 4,5 MB: allí se limita a 4 MB más el margen de multipart. En local se mantienen los 10 MB.
    serverActions: { bodySizeLimit: process.env.VERCEL ? "4.4mb" : "11mb" },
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
