# syntax=docker/dockerfile:1

FROM node:24-alpine AS frontend-build
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:24-alpine AS backend-build
WORKDIR /backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
COPY --from=frontend-build /frontend/dist ./../frontend/dist
RUN npm run build

FROM node:24-alpine AS runtime
RUN apk add --no-cache wget fontconfig ttf-dejavu \
    && addgroup -S giveday \
    && adduser -S giveday -G giveday

WORKDIR /app
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=backend-build --chown=giveday:giveday /backend/dist ./dist
COPY --from=backend-build --chown=giveday:giveday /backend/db ./db
COPY --from=backend-build --chown=giveday:giveday /backend/resources ./resources
COPY --from=backend-build --chown=giveday:giveday /backend/public ./public
RUN mkdir -p /app/data/uploads && chown -R giveday:giveday /app

USER giveday
ENV NODE_ENV=production TZ=UTC
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -q -O /dev/null http://localhost:8080/actuator/health/readiness || exit 1
ENTRYPOINT ["node", "dist/main.js"]
