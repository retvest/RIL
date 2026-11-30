# Multi-stage Dockerfile for RIL Interactive Playground
# Build context: repository root (../../ from playground/)

# Stage 1: Build the RIL binary with Rust
FROM rust:1-slim-bookworm AS rust-builder

WORKDIR /build

# Copy only what we need to build ril-core
COPY servers/retvest-ril/ril-core /build/ril-core

# Build the release binary with locked dependencies
RUN cd ril-core && \
    cargo build --release --locked --manifest-path Cargo.toml && \
    strip target/release/ril

# Stage 2: Runtime with Node.js
FROM node:22-slim

# Create non-root user
RUN useradd -m -u 1001 -s /bin/bash ril

# Copy the compiled RIL binary from the builder stage
COPY --from=rust-builder /build/ril-core/target/release/ril /usr/local/bin/ril

# Copy the playground application
COPY servers/retvest-ril/playground /app/playground

# Set ownership
RUN chown -R ril:ril /app

# Environment variables
ENV HOST=0.0.0.0
ENV PORT=8787
ENV RIL_BIN=/usr/local/bin/ril
ENV RIL_ALLOWED_HOSTS=localhost,127.0.0.1
ENV RIL_RATE_LIMIT=30

# Expose the playground port
EXPOSE 8787

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:8787/healthz', (res) => { process.exit(res.statusCode === 200 ? 0 : 1); }).on('error', () => process.exit(1));"

# Switch to non-root user
USER ril

# Working directory
WORKDIR /app/playground

# Start the server
CMD ["node", "server.mjs"]
