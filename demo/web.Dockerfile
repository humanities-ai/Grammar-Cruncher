# syntax=docker/dockerfile:1
#
# Builds apps/admin and apps/student as production bundles wired to the demo's
# single origin, then serves them with Caddy. Build context is the monorepo root;
# web.Dockerfile.dockerignore keeps node_modules, .env files and friends out of it.
#
# Both builds run in one stage, one after the other, on purpose: separate stages
# would let BuildKit run them concurrently, and two CRA builds at once can exhaust
# a small machine's memory.

FROM node:20-bookworm-slim AS build

ARG DEMO_ORIGIN=http://localhost:8080

# apiParser() takes its dev branch when DEV_HARDSET is true, so these override the
# .env values (real environment variables win over .env in CRA). Each app's .env
# is created from its committed .env.example below; local .env files never reach
# the image.
ENV REACT_APP_DEV_HARDSET=true \
    REACT_APP_BASE_API_DEV=/api \
    REACT_APP_RULE_ENGINE_URL=/rules \
    REACT_APP_STUDENT_URL=${DEMO_ORIGIN} \
    GENERATE_SOURCEMAP=false \
    CI=false \
    NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400"

# Dependencies first so source edits do not reinstall them. One npm ci at the
# workspace root installs both apps from the shared lockfile. packages/ is copied
# whole because a workspace package's package.json must be present to install.
COPY package.json package-lock.json /src/
COPY apps/admin/package.json /src/apps/admin/
COPY apps/student/package.json /src/apps/student/
COPY packages /src/packages
RUN cd /src && npm ci --no-audit --no-fund

# The npm build scripts hard-set NODE_OPTIONS, dropping the heap ceiling above,
# so call react-scripts directly.
COPY apps/admin /src/apps/admin
RUN cd /src/apps/admin && cp .env.example .env && ./node_modules/.bin/react-scripts build
COPY apps/student /src/apps/student
RUN cd /src/apps/student && cp .env.example .env && ./node_modules/.bin/react-scripts build

FROM caddy:2-alpine
COPY demo/Caddyfile /etc/caddy/Caddyfile
# Admin is built for /admin/ (package.json homepage), student for /.
COPY --from=build /src/apps/admin/build /srv/admin
COPY --from=build /src/apps/student/build /srv/student
