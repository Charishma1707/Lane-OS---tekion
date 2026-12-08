# Backend API image. Build context is the repo root because the Prisma schema lives in /database.
FROM node:22-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY backend/package.json backend/package-lock.json ./backend/
COPY database ./database
# postinstall runs `prisma generate`, so the schema must be present before npm ci.
RUN cd backend && npm ci
COPY backend ./backend
RUN cd backend && npm run build

FROM base AS runtime
ENV NODE_ENV=production PORT=4000
COPY --from=build /app/backend ./backend
COPY --from=build /app/database ./database
WORKDIR /app/backend
RUN mkdir -p uploads
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Apply pending migrations, then start. Migrations are idempotent, so restarts are safe.
CMD ["sh", "-c", "npx prisma migrate deploy --schema=../database/prisma/schema.prisma && node dist/server.js"]
