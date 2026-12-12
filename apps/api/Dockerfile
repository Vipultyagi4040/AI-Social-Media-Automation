FROM node:22-alpine AS builder

WORKDIR /app

# Copy workspace manifests
COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/

# Install dependencies for shared and api
RUN npm install --workspace=@postpilot/shared --workspace=@postpilot/api

# Copy source
COPY packages/shared packages/shared
COPY apps/api apps/api

# Generate Prisma client & build workspaces
RUN npx prisma generate --schema=apps/api/prisma/schema.prisma
RUN npm run build -w @postpilot/shared && npm run build -w @postpilot/api

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma

EXPOSE 4000

CMD ["node", "apps/api/dist/server.js"]
