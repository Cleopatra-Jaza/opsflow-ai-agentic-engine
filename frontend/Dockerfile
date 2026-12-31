# syntax=docker/dockerfile:1
# Minimal production Dockerfile for a Next.js (App Router) standalone build.
# When the frontend is scaffolded, ensure next.config.* sets: output: "standalone"

FROM node:20-alpine AS deps
WORKDIR /app
# Install deps only when a Next.js app is present.
COPY frontend/package.json frontend/package-lock.json* ./
RUN if [ -f package.json ]; then npm ci; else mkdir -p node_modules; fi

FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY frontend/ ./
# Ensure public exists for COPY even on minimal/fresh clones.
RUN mkdir -p public
RUN if [ -f package.json ]; then npm run build; else mkdir -p .next/standalone .next/static public && echo "console.log('Frontend placeholder - scaffold Next.js app to enable build');" > .next/standalone/server.js; fi

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs

# Standalone output (requires output: "standalone" in next.config)
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
