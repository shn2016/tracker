# syntax=docker/dockerfile:1

# Targets:
#   tools   all dependencies and the source, for one-off scripts
#           (db:migrate, db:import, check-prices) run via `docker compose run`.
#   runner  the production web app (Next.js standalone server).

FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM deps AS tools
COPY . .
USER node
CMD ["npm", "run", "db:migrate"]

FROM deps AS build
COPY . .
ENV TRACKER_STANDALONE_BUILD=1
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
