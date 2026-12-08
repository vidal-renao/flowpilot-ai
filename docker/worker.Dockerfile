# FlowPilot AI · worker de la cola (spec 002, ADR-0008)
# Construir desde la raíz: docker build -f docker/worker.Dockerfile -t flowpilot-worker .
# © 2026 VIDAL ECOSYSTEM
FROM node:22.23.4-alpine AS deps
WORKDIR /app
COPY worker/package.json worker/package-lock.json ./
RUN npm ci --omit=dev

FROM node:22.23.4-alpine
ENV NODE_ENV=production
# Parches de Alpine posteriores a la imagen base (Trivy falla con HIGH corregibles).
RUN apk upgrade --no-cache
# El worker no usa npm en ejecución: se elimina para reducir superficie.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn-*
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY worker/package.json worker/loop.ts worker/index.ts ./
USER node
CMD ["node", "--disable-warning=ExperimentalWarning", "index.ts"]
