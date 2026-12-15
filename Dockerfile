FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY client ./client
RUN npm run build

FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public/index.html ./public/index.html
COPY --from=build /app/public/assets ./public/assets
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/app.db NODE_OPTIONS=--disable-warning=ExperimentalWarning
VOLUME /data
EXPOSE 3000
CMD ["node", "src/server.js"]
