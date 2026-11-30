# Frontend — Next.js 16 (standalone output), multi-stage build.
# NODE_TLS_REJECT_UNAUTHORIZED=0 in the build stages works around a corporate
# TLS-inspecting proxy for build-time downloads (npm registry, Google Fonts).
# It is BUILD-TIME ONLY and is not present in the final runtime image.

FROM node:22-alpine AS deps
WORKDIR /app
ENV NODE_TLS_REJECT_UNAUTHORIZED=0
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS builder
WORKDIR /app
ENV NODE_TLS_REJECT_UNAUTHORIZED=0
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Public settings baked into the browser bundle at build time
ARG NEXT_PUBLIC_API_BASE=http://localhost:8000
ARG NEXT_PUBLIC_DEMO_HINTS=0
ENV NEXT_PUBLIC_API_BASE=$NEXT_PUBLIC_API_BASE NEXT_PUBLIC_DEMO_HINTS=$NEXT_PUBLIC_DEMO_HINTS
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
# Standalone server + static assets only
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
EXPOSE 3000
CMD ["node", "server.js"]
