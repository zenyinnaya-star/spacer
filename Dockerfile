# Spacer server for any host that runs a container (Render, Railway, Fly, a small VPS).
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production HOSTED=1 PORT=3000 DB_PATH=/data/spacer.db PROBLEMS_FILE=/data/problems.jsonl
VOLUME /data
EXPOSE 3000
CMD ["node", "server/server.js"]
