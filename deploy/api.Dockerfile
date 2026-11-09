# The GC API. Build context: the repo root. Not buildable until gc-api (apps/api) merges.
#   docker build -f deploy/api.Dockerfile .
FROM node:20.20.2-slim
# NODE_ENV is set in the image so the production refusals fire even if the env file is wrong.
# HOST binds every interface inside the container only; the compose file publishes nothing.
ENV NODE_ENV=production \
    PORT=3002 \
    HOST=0.0.0.0
WORKDIR /repo

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
RUN npm ci -w gc-api --omit=dev

COPY apps/api/src apps/api/src
COPY apps/api/bin apps/api/bin
COPY apps/api/migrations apps/api/migrations

USER node
EXPOSE 3002
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=3 CMD node -e "fetch('http://127.0.0.1:3002/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["npm","start","-w","gc-api"]
