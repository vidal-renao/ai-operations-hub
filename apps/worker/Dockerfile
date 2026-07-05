# ai-ops-hub-worker — BullMQ consumer.
# Build context = MONOREPO ROOT (Railway: root directory empty, dockerfilePath apps/worker/Dockerfile).
# Runs TS directly via tsx: workspace packages export ./src/*.ts (moduleResolution bundler),
# so a tsc build would emit imports Node can't resolve — tsx is the supported runtime here.

FROM node:22-alpine

WORKDIR /app
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/worker ./apps/worker

RUN pnpm install --frozen-lockfile --filter @hub/worker...

ENV NODE_ENV=production
CMD ["pnpm", "--filter", "@hub/worker", "start"]
