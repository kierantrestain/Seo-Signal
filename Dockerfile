FROM node:22-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
COPY workers ./workers
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @signal/web build
RUN pnpm --filter @signal/api bundle

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps ./apps
COPY --from=build /app/workers ./workers
EXPOSE 4000
# API by default; the worker service overrides this with apps/api/dist/worker.mjs
CMD ["node", "apps/api/dist/server.mjs"]
