FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.30.1 --activate
WORKDIR /app

# Install dependencies
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/web/package.json ./packages/web/
COPY packages/shared/package.json ./packages/shared/
# The web app imports the local HealthKit Capacitor plugin (a no-op on web),
# so the workspace package must be present to install and build.
COPY packages/healthkit/package.json ./packages/healthkit/
RUN pnpm install --frozen-lockfile

# Development target
FROM deps AS development
COPY packages/shared/ ./packages/shared/
COPY packages/healthkit/ ./packages/healthkit/
RUN pnpm --filter @macrotracker/healthkit build
COPY packages/web/ ./packages/web/
EXPOSE 3000
CMD ["pnpm", "--filter", "@macrotracker/web", "dev"]

# Build
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared/ ./packages/shared/
COPY packages/healthkit/ ./packages/healthkit/
COPY packages/web/ ./packages/web/
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @macrotracker/shared build
RUN pnpm --filter @macrotracker/healthkit build
RUN pnpm --filter @macrotracker/web build

# Production
FROM base AS production
COPY --from=build /app/packages/web/.next/standalone ./
COPY --from=build /app/packages/web/.next/static ./packages/web/.next/static
COPY --from=build /app/packages/web/public ./packages/web/public
# Front door: Next.js plus forwarding the AI assistant paths to the mcp
# container (serve.mjs, docs/MCP.md).
COPY packages/web/serve.mjs packages/web/mcp-paths.mjs ./
EXPOSE 3000
ENV PORT=3000
CMD ["node", "serve.mjs"]
