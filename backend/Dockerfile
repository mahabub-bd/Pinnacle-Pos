# syntax=docker/dockerfile:1

# --- deps: full install, dev dependencies included --------------------------
# Unlike a pruned install, this keeps the Prisma CLI and, crucially, the
# generated client, which lives inside pnpm's virtual store.
FROM node:22-alpine AS deps
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.29.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
# Cache mount keeps the pnpm store between builds, so repeat builds only
# download what changed.
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# --- builder: generate the Prisma client, compile Nest ----------------------
FROM node:22-alpine AS builder
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.29.0 --activate
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm run build

# --- runner -----------------------------------------------------------------
FROM node:22-alpine AS runner
RUN apk add --no-cache libc6-compat openssl wget
WORKDIR /app

ENV NODE_ENV=production \
    PORT=4000 \
    HOST=0.0.0.0 \
    HOME=/home/node

# node_modules is copied verbatim. Pruning it would strip the generated Prisma
# client (it is written into the virtual store, not node_modules/.prisma) and
# the Prisma CLI, which is a devDependency.
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=builder --chown=node:node /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/prisma ./prisma

RUN mkdir -p /app/public/uploads/products && chown -R node:node /app/public

USER node
EXPOSE 4000

# Swarm ignores HEALTHCHECK; it applies to `docker run` / compose.
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1

# No `prisma migrate deploy` in the CMD: this app ships no prisma/migrations
# directory — it creates and seeds its schema at runtime (src/domain/db.ts).
CMD ["node", "dist/main.js"]
