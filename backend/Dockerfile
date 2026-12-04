# Build context is the repository root (render.yaml: dockerContext ".")
# .dockerignore excludes node_modules, .git, web/dist
FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY contracts/package.json ./contracts/
COPY backend/package.json ./backend/
COPY web/package.json ./web/
COPY extension/package.json ./extension/
RUN npm ci --workspace=backend --workspace=contracts --ignore-scripts
COPY contracts ./contracts
COPY backend ./backend
RUN npm run build -w backend

FROM node:24-alpine
ENV NODE_ENV=production NODE_OPTIONS=--max-old-space-size=384
WORKDIR /app
COPY package.json package-lock.json ./
COPY contracts/package.json ./contracts/
COPY backend/package.json ./backend/
COPY web/package.json ./web/
COPY extension/package.json ./extension/
RUN npm ci --omit=dev --workspace=backend --workspace=contracts --ignore-scripts && npm cache clean --force
COPY --from=build /repo/backend/dist ./backend/dist
COPY --from=build /repo/backend/migrations ./backend/migrations
USER node
EXPOSE 8080
CMD ["node", "backend/dist/server.js"]
