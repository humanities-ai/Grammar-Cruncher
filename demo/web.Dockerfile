# syntax=docker/dockerfile:1
#
# Builds gc-admin and gc-student as production bundles wired to the demo's single
# origin, then serves them with Caddy. Build context is the directory holding both
# repos; web.Dockerfile.dockerignore keeps node_modules and friends out of it.
#
# Both builds run in one stage, one after the other, on purpose: separate stages
# would let BuildKit run them concurrently, and two CRA builds at once can exhaust
# a small machine's memory.

FROM node:20-bookworm-slim AS build

ARG DEMO_ORIGIN=http://localhost:8080

# apiParser() takes its dev branch when DEV_HARDSET is true, so these override the
# committed .env values (real environment variables win over .env in CRA).
ENV REACT_APP_DEV_HARDSET=true \
    REACT_APP_BASE_API_DEV=/api \
    REACT_APP_RULE_ENGINE_URL=/rules \
    REACT_APP_STUDENT_URL=${DEMO_ORIGIN} \
    GENERATE_SOURCEMAP=false \
    CI=false \
    NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400"

# Dependencies first so source edits do not reinstall them.
COPY gc-admin/package.json gc-admin/package-lock.json /src/gc-admin/
RUN cd /src/gc-admin && npm ci --no-audit --no-fund
COPY gc-student/package.json gc-student/package-lock.json /src/gc-student/
RUN cd /src/gc-student && npm ci --no-audit --no-fund

# The npm build scripts hard-set NODE_OPTIONS, dropping the heap ceiling above,
# so call react-scripts directly.
COPY gc-admin /src/gc-admin
RUN cd /src/gc-admin && ./node_modules/.bin/react-scripts build
COPY gc-student /src/gc-student
RUN cd /src/gc-student && ./node_modules/.bin/react-scripts build

FROM caddy:2-alpine
COPY gc-admin/demo/Caddyfile /etc/caddy/Caddyfile
# Admin is built for /admin/ (package.json homepage), student for /.
COPY --from=build /src/gc-admin/build /srv/admin
COPY --from=build /src/gc-student/build /srv/student
