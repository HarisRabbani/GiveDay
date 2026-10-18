# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Stage 1: build the React frontend
# ---------------------------------------------------------------------------
FROM node:20-alpine AS frontend-build
WORKDIR /frontend

# Copy manifests first so npm ci is cached across rebuilds when only source changes.
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# ---------------------------------------------------------------------------
# Stage 2: build the Spring Boot backend
# ---------------------------------------------------------------------------
FROM maven:3.9-eclipse-temurin-21 AS backend-build
WORKDIR /backend

# Copy only the POM first so dependency resolution is cached across rebuilds.
COPY backend/pom.xml ./
RUN mvn -B dependency:go-offline

COPY backend/src ./src

# Bake the compiled frontend into Spring's static resources. Do NOT activate the
# `frontend` Maven profile here -- it re-runs npm install/build itself, which is
# slower and defeats the layer caching above.
COPY --from=frontend-build /frontend/dist/. ./src/main/resources/static/

RUN mvn -B package -DskipTests

# ---------------------------------------------------------------------------
# Stage 3: minimal runtime image
# ---------------------------------------------------------------------------
FROM eclipse-temurin:21-jre-alpine AS runtime

# wget is used by the HEALTHCHECK below; not present in the base JRE alpine image.
RUN apk add --no-cache wget \
    && addgroup -S giveday \
    && adduser -S giveday -G giveday

WORKDIR /app

RUN mkdir -p /app/data/uploads && chown -R giveday:giveday /app

COPY --from=backend-build --chown=giveday:giveday /backend/target/*.jar /app/app.jar

USER giveday

EXPOSE 8080

# Container-aware heap sizing; UTC keeps timestamps consistent with the
# timestamptz columns and Hibernate's jdbc.time_zone=UTC setting.
ENV JAVA_TOOL_OPTIONS="-XX:+UseContainerSupport -Duser.timezone=UTC"

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -q -O /dev/null http://localhost:8080/actuator/health/readiness || exit 1

# Exec form with no baked-in args, so `docker compose run app --create-with-dummy-data`
# (or any other extra CLI arg) is appended to this command rather than replacing it.
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/app.jar"]
