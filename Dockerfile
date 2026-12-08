FROM node:20-bookworm-slim AS base
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY --from=base /app/dist ./dist
COPY data ./data
# config/keys.yaml is NOT copied: it holds the API keys and is mounted read-only by docker-compose.yml.
EXPOSE 8000
CMD ["node", "dist/api/server.js"]
