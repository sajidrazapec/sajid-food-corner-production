# Self-hosting option (VPS, Cloud Run, Fly.io, etc). One image per site:
#   docker build --build-arg SITE=customer -t sfc-customer .
#   docker build --build-arg SITE=admin    -t sfc-admin .
FROM node:22-alpine AS build
WORKDIR /app
ARG CSP_MODE=report-only
ENV CSP_MODE=$CSP_MODE
COPY package.json ./
COPY scripts ./scripts
COPY src ./src
RUN node scripts/build.mjs && node scripts/validate.mjs

FROM nginxinc/nginx-unprivileged:1.31-alpine
ARG SITE=customer
COPY --from=build /app/dist/${SITE} /usr/share/nginx/html
COPY --from=build /app/dist/_config/${SITE}.headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist/_config/${SITE}.nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/robots.txt >/dev/null || exit 1
