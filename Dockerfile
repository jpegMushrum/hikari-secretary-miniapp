FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.28-alpine AS runtime
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1

# Development only. Generate a unique localhost key at startup, outside image layers.
FROM golang:1.27.3-alpine AS certtool
RUN CGO_ENABLED=0 go build -o /localhost-cert /usr/local/go/src/crypto/tls/generate_cert.go

FROM runtime AS local
COPY --from=certtool /localhost-cert /usr/local/bin/localhost-cert
COPY dev/localhost-tls.sh /docker-entrypoint.d/15-localhost-tls.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/15-localhost-tls.sh && chmod +x /docker-entrypoint.d/15-localhost-tls.sh

FROM runtime AS production
