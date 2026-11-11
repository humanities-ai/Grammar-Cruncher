# Both web apps behind nginx. Build context: the repo root.
#   docker build -f deploy/web.Dockerfile .
FROM node:20.20.2 AS build
ARG PUBLIC_ORIGIN=https://grammarcruncher.languages.ufl.edu
WORKDIR /repo

# NODE_ENV stays unset here: it would drop the dev dependencies the build needs.
COPY package.json package-lock.json ./
COPY apps/admin/package.json apps/admin/package.json
COPY apps/student/package.json apps/student/package.json
RUN npm ci -w gc-admin -w gc-student

COPY apps/admin/public apps/admin/public
COPY apps/admin/src apps/admin/src
COPY apps/student/public apps/student/public
COPY apps/student/src apps/student/src
COPY deploy/check-bundle.sh deploy/check-bundle.sh

ENV GENERATE_SOURCEMAP=false \
    REACT_APP_BASE_API_PROD=/api \
    REACT_APP_RULE_ENGINE_URL=/rules \
    REACT_APP_VERSION=v1.2 \
    REACT_APP_DEV_HARDSET=false \
    REACT_APP_STUDENT_URL=${PUBLIC_ORIGIN} \
    REACT_APP_RECYCLE_VOCAB=true

# The binary is called directly: the npm scripts override NODE_OPTIONS.
RUN cd apps/admin && NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" ./node_modules/.bin/react-scripts build
RUN cd apps/student && NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=1400" ./node_modules/.bin/react-scripts build
RUN deploy/check-bundle.sh apps/admin/build apps/student/build

FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /repo/apps/student/build /usr/share/nginx/html
COPY --from=build /repo/apps/admin/build /usr/share/nginx/html/admin
USER nginx
RUN nginx -t
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 CMD wget -q --spider http://127.0.0.1:8080/index.html && wget -q --spider http://127.0.0.1:8080/admin/index.html
