FROM node:22-slim AS frontend-builder

WORKDIR /usr/src/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

FROM rust:1-slim-bookworm AS backend-builder

WORKDIR /usr/src

COPY Cargo.toml Cargo.lock ./
COPY migration ./migration
COPY src ./src
COPY config ./config
COPY --from=frontend-builder /usr/src/frontend/dist ./frontend/dist

RUN cargo build --release --bin shortener-cli

FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app/data

WORKDIR /usr/app

COPY --from=frontend-builder /usr/src/frontend/dist ./frontend/dist
COPY --from=backend-builder /usr/src/config ./config
COPY --from=backend-builder /usr/src/target/release/shortener-cli ./shortener-cli

ENV LOCO_ENV=production
EXPOSE 5150

ENTRYPOINT ["/usr/app/shortener-cli"]
CMD ["start"]
