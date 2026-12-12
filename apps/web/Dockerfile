FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/

RUN npm install --workspace=@postpilot/shared --workspace=@postpilot/web

COPY packages/shared packages/shared
COPY apps/web apps/web

ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL

RUN npm run build -w @postpilot/shared && npm run build -w @postpilot/web

FROM nginx:alpine AS runner

COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
