# Single-container deployment: Next.js + Socket.IO in one Node process
FROM node:22-alpine AS base
# Prisma's migration engine links against OpenSSL; installing it first lets npm pick the right build
RUN apk add --no-cache openssl
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm ci

FROM base AS prod-deps
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

FROM base AS builder
# NEXT_PUBLIC_* values are baked into the pages at build time. App Platform passes build-time
# variables to a Dockerfile only as build args, so each one must be declared here.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_PRIVACY_EMAIL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
# Docker sets HOSTNAME to the container id; listen on every interface instead
ENV HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=builder /app/package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/data ./data
COPY --from=builder /app/src ./src
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/next.config.ts ./next.config.ts
# For the PRE_DEPLOY migration job (npm run db:deploy)
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/scripts/db-deploy.ts ./scripts/db-deploy.ts
RUN chown -R node:node /app
USER node

EXPOSE 3000
# Node directly (not `npm run start`): about 50 MB less memory, and SIGTERM reaches the server so a
# deploy shuts it down cleanly. The heap cap makes Node clean up well before the 512 MB plan's limit
CMD ["node", "--max-old-space-size=320", "--import", "tsx", "server.ts"]
