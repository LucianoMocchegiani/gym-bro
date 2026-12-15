# Imagen Next.js (standalone). NEXT_PUBLIC_* se bakean en el build.
FROM node:24-alpine AS deps

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ARG NEXT_PUBLIC_APP_DOMAIN=
ARG NEXT_PUBLIC_WEB_PORT=3002
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3002
ARG NEXT_PUBLIC_AGENT_RUNTIME_URL=https://agent-runtime.faciliter.xyz
ARG NEXT_PUBLIC_LOGIN_PROXY_URL=https://login.faciliter.xyz

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_APP_DOMAIN=$NEXT_PUBLIC_APP_DOMAIN
ENV NEXT_PUBLIC_WEB_PORT=$NEXT_PUBLIC_WEB_PORT
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_AGENT_RUNTIME_URL=$NEXT_PUBLIC_AGENT_RUNTIME_URL
ENV NEXT_PUBLIC_LOGIN_PROXY_URL=$NEXT_PUBLIC_LOGIN_PROXY_URL
ENV NEXT_TELEMETRY_DISABLED=1

RUN npx next build

FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup -g 1001 -S nodejs \
  && adduser -S nextjs -u 1001

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]
