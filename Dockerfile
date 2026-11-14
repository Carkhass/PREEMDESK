# Construit l'application, puis ne garde que ce qu'il faut pour la faire tourner.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
# Le YAML, `.env`, les notes, les fonds et l'historique vivent dans /data : un volume, jamais dans l'image.
# BODY_SIZE_LIMIT : un fond d'écran peut peser 16 Mo.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    BODY_SIZE_LIMIT=17M \
    PREEMDESK_CONFIG=/data/preemdesk.yaml \
    PREEMDESK_ENV=/data/.env
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --from=build /app/build ./build
COPY --from=build /app/server.js ./server.js
COPY --from=build /app/config/preemdesk.example.yaml ./config/preemdesk.example.yaml
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -qO- http://127.0.0.1:3000/api/version > /dev/null || exit 1
# server.js : le serveur d'adapter-node, plus le WebSocket du terminal.
CMD ["node", "server.js"]
