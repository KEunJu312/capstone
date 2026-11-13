FROM golang:1.27.4-alpine AS build
WORKDIR /src
RUN wget -qO- https://github.com/tianon/gosu/archive/refs/tags/1.19.tar.gz | tar xz --strip-components=1 \
    && go get github.com/moby/sys/user@v0.5.0 golang.org/x/sys@v0.50.0 \
    && CGO_ENABLED=0 go build -trimpath -ldflags='-s -w' -o /out/gosu .

FROM postgres:16.15-alpine3.24
RUN apk upgrade --no-cache
COPY --from=build --chmod=755 /out/gosu /usr/local/bin/gosu
RUN gosu postgres id -u
