# Construit l'application, puis ne garde que ce qu'il faut pour la faire tourner.
# Le build ne produit que du JavaScript : il tourne sur la machine qui construit, sans émulation pour arm64.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
# Le shell du terminal : bash, et le client SSH pour joindre ses machines.
RUN apk add --no-cache bash openssh-client
# Le YAML, `.env`, les notes, les fonds, l'historique et le dossier personnel du shell (home/ : clés
# SSH, known_hosts) vivent dans /data : un volume, jamais dans l'image.
# BODY_SIZE_LIMIT : un fond d'écran peut peser 16 Mo.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    BODY_SIZE_LIMIT=17M \
    PREEMDESK_CONFIG=/data/preemdesk.yaml \
    PREEMDESK_ENV=/data/.env
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
# Le pseudo-terminal du shell : le module livre un binaire pour Alpine (musl), mais ne le cherche que
# sous le nom de Linux glibc. Il passe là où le module regarde d'abord, puis un shell doit s'ouvrir :
# une image où le terminal ne marcherait pas ne se construit pas.
RUN cd node_modules/@homebridge/node-pty-prebuilt-multiarch \
 && mkdir -p build/Release \
 && cp "prebuilds/linux-musl-$(node -p process.arch)/pty.node" build/Release/pty.node \
 && cd /app \
 && node -e "const pty = require('@homebridge/node-pty-prebuilt-multiarch'); \
    const shell = pty.spawn('/bin/bash', ['-c', 'exit 0'], {}); \
    shell.onExit(({ exitCode }) => process.exit(exitCode));"
COPY --from=build /app/build ./build
COPY --from=build /app/server.js ./server.js
COPY --from=build /app/config/preemdesk.example.yaml ./config/preemdesk.example.yaml
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -qO- http://127.0.0.1:3000/api/version > /dev/null || exit 1
# Le commit de l'image, pour la ligne de démarrage. En dernier : il change à chaque build.
ARG PREEMDESK_COMMIT=""
ENV PREEMDESK_COMMIT=$PREEMDESK_COMMIT
# server.js : le serveur d'adapter-node, plus le WebSocket du terminal.
CMD ["node", "server.js"]
