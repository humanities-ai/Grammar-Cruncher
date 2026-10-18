# GC 2.0 demo bundle

The whole of Grammar Cruncher 2.0 — instructor app, student app, mock backend and Rule
Engine — in Docker, behind one port. For demos and presentations: no Node, Python or API
access to UF required.

| URL | What |
|---|---|
| http://localhost:8080/admin | Instructor app |
| http://localhost:8080 | Student app |

## What you need

- **Docker Desktop** (macOS/Windows) or Docker Engine with Compose v2.24+ **and the buildx
  plugin** (Linux; `docker buildx version` must work). Without buildx, Docker falls back to
  its legacy builder, which ignores this directory's per-Dockerfile `.dockerignore` files
  and ships every `node_modules` into the build.
  Give Docker at least **4 GB of memory** (Docker Desktop → Settings → Resources); the
  first build compiles both apps.
- Both repos cloned **side by side**:

  ```bash
  git clone -b feature-gc-2.0-ui git@github.com:humanities-ai/gc-admin.git
  git clone -b feature-gc-2.0-ui git@github.com:humanities-ai/gc-student.git
  ```

## Run it

```bash
cd gc-admin/demo
docker compose up --build -d      # first run: ~10 minutes; later runs: seconds
```

Open http://localhost:8080/admin. The Rule Engine loads a language model at start-up, so
word info can take ~30 seconds to appear after the containers start.

```bash
docker compose ps                 # is everything up?
docker compose logs -f rules      # watch a service
docker compose down               # stop (authored content is kept)
docker compose down -v            # stop AND reset content to the seed data
```

After pulling new code, run `docker compose up --build -d` again.

## Translation and example sentences (optional)

These call DeepL and Anthropic. Without keys the apps work normally and those two panels
stay empty. To enable them:

```bash
cp keys.env.example keys.env      # then fill in both keys
docker compose up -d rules        # restart the Rule Engine to pick them up
```

Use demo-specific, spend-capped keys — every chip edit in the student app calls both
services. `keys.env` is gitignored and never baked into an image.

## Port 8080 taken?

```bash
DEMO_PORT=9090 docker compose up --build -d
```

The port is compiled into the instructor app's Preview link, so changing it needs the
`--build`.

## How it fits together

```
browser ──▶ web :8080 (Caddy)
              /admin/*  → gc-admin production build
              /*        → gc-student production build
              /api/*    → mock   (gc-admin/mock-backend, content in the mock-data volume)
              /rules/*  → rules  (gc-student/rule-engine)
```

The apps are production builds with `REACT_APP_DEV_HARDSET=true`, so `apiParser()` uses
its dev branch, pointed at the relative `/api`. Everything shares one origin, so the Rule
Engine's localhost CORS allowlist never comes into play. No application code is changed;
the overrides are all in `web.Dockerfile`.

Port 8080 is bound to `127.0.0.1` only. Neither app has authentication, so do not expose
it to a network without putting access control in front of it first.
