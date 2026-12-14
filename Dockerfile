FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4173

COPY package.json ./
COPY index.html styles.css server.js README.md LICENSE NOTICE.md CHANGELOG.md ./
COPY src ./src
COPY tests ./tests

EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:4173/api/health >/dev/null || exit 1

USER node

CMD ["node", "server.js"]
