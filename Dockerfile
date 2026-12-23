# syntax=docker/dockerfile:1

FROM --platform=$BUILDPLATFORM node:22-slim AS frontend-builder

WORKDIR /usr/src/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY frontend/ ./
COPY docs/legal/privacy.md docs/legal/terms.md docs/legal/abuse.md docs/legal/young-visitors.md /usr/src/docs/legal/
RUN npm run build

FROM --platform=$BUILDPLATFORM rust:1-slim-bookworm AS backend-builder

ARG BUILDARCH
ARG TARGETARCH

RUN set -eux; \
    if [ "$TARGETARCH" = "amd64" ] && [ "$BUILDARCH" != "amd64" ]; then \
        apt-get update \
        && apt-get install -y --no-install-recommends gcc-x86-64-linux-gnu libc6-dev-amd64-cross \
        && rm -rf /var/lib/apt/lists/*; \
        rustup target add x86_64-unknown-linux-gnu; \
    elif [ "$TARGETARCH" = "arm64" ] && [ "$BUILDARCH" != "arm64" ]; then \
        apt-get update \
        && apt-get install -y --no-install-recommends gcc-aarch64-linux-gnu libc6-dev-arm64-cross \
        && rm -rf /var/lib/apt/lists/*; \
        rustup target add aarch64-unknown-linux-gnu; \
    fi

WORKDIR /usr/src

COPY Cargo.toml Cargo.lock ./
COPY migration ./migration
COPY src ./src
COPY config ./config
COPY --from=frontend-builder /usr/src/frontend/dist ./frontend/dist

RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/usr/local/cargo/git \
    --mount=type=cache,id=shortener-target-${TARGETARCH},target=/usr/src/target \
    set -eux; \
    if [ "$TARGETARCH" = "amd64" ] && [ "$BUILDARCH" != "amd64" ]; then \
        export CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER=x86_64-linux-gnu-gcc; \
        export CC_x86_64_unknown_linux_gnu=x86_64-linux-gnu-gcc; \
        export AR_x86_64_unknown_linux_gnu=x86_64-linux-gnu-ar; \
        cargo build --release --target x86_64-unknown-linux-gnu --bin shortener-cli; \
        cp target/x86_64-unknown-linux-gnu/release/shortener-cli /usr/src/shortener-cli; \
    elif [ "$TARGETARCH" = "arm64" ] && [ "$BUILDARCH" != "arm64" ]; then \
        export CARGO_TARGET_AARCH64_UNKNOWN_LINUX_GNU_LINKER=aarch64-linux-gnu-gcc; \
        export CC_aarch64_unknown_linux_gnu=aarch64-linux-gnu-gcc; \
        export AR_aarch64_unknown_linux_gnu=aarch64-linux-gnu-ar; \
        cargo build --release --target aarch64-unknown-linux-gnu --bin shortener-cli; \
        cp target/aarch64-unknown-linux-gnu/release/shortener-cli /usr/src/shortener-cli; \
    else \
        cargo build --release --bin shortener-cli; \
        cp target/release/shortener-cli /usr/src/shortener-cli; \
    fi

FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app/data

WORKDIR /usr/app

COPY --from=frontend-builder /usr/src/frontend/dist ./frontend/dist
COPY --from=backend-builder /usr/src/config ./config
COPY --from=backend-builder /usr/src/shortener-cli ./shortener-cli

ENV LOCO_ENV=production
EXPOSE 5150

ENTRYPOINT ["/usr/app/shortener-cli"]
CMD ["start", "--scheduler"]
