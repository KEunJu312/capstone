FROM golang:1.27.4-alpine AS go
FROM caddy:2.11.9-builder-alpine AS build
COPY --from=go /usr/local/go /usr/local/go
RUN xcaddy build v2.11.9 \
    --replace golang.org/x/net=golang.org/x/net@v0.62.0 \
    --replace golang.org/x/crypto=golang.org/x/crypto@v0.59.0 \
    --replace go.opentelemetry.io/otel/sdk=go.opentelemetry.io/otel/sdk@v1.47.0 \
    --replace go.opentelemetry.io/otel/sdk/log=go.opentelemetry.io/otel/sdk/log@v1.47.0 \
    --replace go.opentelemetry.io/otel/trace=go.opentelemetry.io/otel/trace@v1.47.0

FROM caddy:2.11.9-alpine
RUN apk upgrade --no-cache
COPY --from=build /usr/bin/caddy /usr/bin/caddy
