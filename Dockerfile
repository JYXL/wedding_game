FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY web ./web
RUN mkdir -p /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=3000 DATA_DIR=/data DEMO_MODE=0
EXPOSE 3000
VOLUME ["/data"]
CMD ["node","server/index.js"]
