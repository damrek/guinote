/* The native tsc binary runs on glibc; the runtime image can stay on alpine
   because ws is pure JavaScript and the served tree is plain files. */
FROM node:22-bookworm-slim AS build
WORKDIR /build

COPY package.json package-lock.json ./
RUN npm ci && npm cache clean --force

COPY tsconfig.json index.html favicon.ico ./
COPY css ./css
COPY src ./src
COPY server ./server
COPY tools ./tools
COPY tests ./tests
RUN npm run build

FROM node:22-alpine

ENV NODE_ENV=production
ENV PORT=8787
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /build/index.html /build/favicon.ico ./
COPY --from=build /build/css ./css
COPY --from=build /build/assets ./assets
COPY --from=build /build/dist ./dist

USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8787) + '/').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

CMD ["node", "dist/server.js"]
