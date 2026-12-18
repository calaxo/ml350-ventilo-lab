FROM node:22-alpine AS deps
# libc6-compat + toolchain pour compiler le module natif better-sqlite3
# (uniquement dans cet étage : le binaire compilé est ensuite copié dans runner).
RUN apk add --no-cache libc6-compat python3 make g++
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-alpine AS runner
WORKDIR /app

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 expressjs

COPY --from=deps /app/node_modules ./node_modules
COPY server.js ./
COPY lib/ ./lib/
COPY assets/ ./assets/

# Volume de données (logs télémétrie / expériences)
RUN mkdir -p /data && chown -R expressjs:nodejs /data

USER expressjs

ENV PORT=5500
ENV DATA_DIR=/data
EXPOSE 5500

CMD ["node", "server.js"]
