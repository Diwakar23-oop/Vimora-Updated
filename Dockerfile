FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY frontend/package.json frontend/package.json
COPY backend/package.json backend/package.json
RUN npm ci
COPY frontend frontend
COPY backend backend
RUN DATABASE_URL=postgresql://build:build@127.0.0.1:5432/vimora npm run db:generate && npm run build

FROM build AS release
RUN npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=release --chown=node:node /app/package.json ./package.json
COPY --from=release --chown=node:node /app/node_modules ./node_modules
COPY --from=release --chown=node:node /app/backend ./backend
COPY --from=release --chown=node:node /app/frontend/dist ./frontend/dist
USER node
EXPOSE 5000
WORKDIR /app
CMD ["node", "backend/src/index.js"]
