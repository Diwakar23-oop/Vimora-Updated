FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY client/package.json client/package.json
COPY server/package.json server/package.json
RUN npm ci
COPY client client
COPY server server
RUN npm run db:generate && npm run build

FROM build AS release
RUN npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=release --chown=node:node /app/package.json ./package.json
COPY --from=release --chown=node:node /app/node_modules ./node_modules
COPY --from=release --chown=node:node /app/server ./server
COPY --from=release --chown=node:node /app/client/dist ./client/dist
USER node
EXPOSE 5000
CMD ["node", "src/index.js"]
WORKDIR /app/server
