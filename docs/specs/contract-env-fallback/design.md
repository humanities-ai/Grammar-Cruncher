# Contract check runs without a readable .env — design

## Components
Only `apps/admin/mock-backend/verify.js` changes in behaviour. It's a script run by
`npm run mock-backend:verify`, `scripts/contract.sh` (hence `scripts/ci.sh` and `agent-verify e2e`)
and `contract.yml`.

### verify.js
Split today's top-level code into small functions, exported for tests. The script still runs when it's
executed directly (`if (require.main === module) main()`):

```js
// envSource(appDir) → { file, fallback: boolean, reason } | null
//   usable(f): fs.statSync(f).isFile() && fs.accessSync(f, fs.constants.R_OK) both succeed
//   usable(.env)          → { file: .env,         fallback: false }
//   else .env.example exists → { file: .env.example, fallback: true, reason: "missing" | "unreadable" }
//   else null
// loadEnv(file)           → unchanged parser (R8)
// missingKeys(env)        → the three required keys that are absent or empty (R5)
// main()                  → resolve both apps, print notes (R3/R4), check keys (R5), run the 13 calls
```

- "Usable" is decided per app, so admin can use its `.env` while student uses its template.
- `reason` comes from what failed. `ENOENT` → `missing`. Anything else (`EACCES`, `EPERM`, not a
  regular file) → `unreadable`, with no attempt to tell the sandbox from bad permissions (open
  question 1).
- Notes go to stdout before the results. For example:
  `note: admin uses apps/admin/.env.example (apps/admin/.env is unreadable — sandboxed?)`.
- An `fs.accessSync` / `statSync` call followed by `readFileSync` can race, which is harmless here. If
  the read itself throws `EACCES`, treat it like `unreadable` and fall back, so the race can't bring
  back today's crash.

### No API contract change
The URLs, headers (`Origin`), calls and shape checks stay exactly as they are (R8). The mock backend
is untouched.

### Tests: `apps/admin/mock-backend/test/verify-env.test.js` (new)
`node:test`, zero dependencies, run by `npm run test:mock` (and so by `agent-verify fast` through
`EXTRA_FAST_CMD`, and by `admin.yml`). Each case builds a temp app dir with synthetic files:
- R1: a regular `.env` and an `.env.example` → `.env` and no fallback.
- R2: no `.env` → template, reason `missing`; `.env` with mode `000` → `unreadable`; `.env` as a
  symlink to `/dev/null` (a character device, like the sandbox mask) → `unreadable`; `.env` as a
  directory → `unreadable`.
- R4: neither → `null`.
- R5: `missingKeys` on an env with one key blank and one absent.
- R6 [PROPERTY]: a seeded mulberry32 generator (no fast-check, to stay dependency-free) makes 200
  random pairs of key/value sets. Keys match `[A-Z_]+` and values are printable, unquoted and have no
  surrounding spaces: the inputs today's parser accepts unchanged. Writing them as `.env` / `.env.example`, `loadEnv(envSource(d).file)`
  deep-equals the `.env` set every time.
- R8: `loadEnv` on today's formats (`K=v`, `K = v`, `K = "v"`, comments, blank lines) gives the
  same result as the current parser (pinned expected values).
- R3/R4 output and R4/R5 exit codes: spawn `verify.js --apps-dir <temp>` (see below) with no server
  running. R4 (admin) and R5 exit 1 before any fetch. For R3, check the note is printed before the
  first result line; the calls then fail, because nothing is listening, which the test expects.

The mode-`000` case is skipped when running as root, where `chmod` doesn't stop reads. The test says
so in its name, not silently.

**Spawning for R3–R5** needs verify.js to look somewhere other than `../` and `../../student`. Add one
optional flag, `--apps-dir <dir>` (default: the real `apps/`), used only by tests. That's the only
interface change, and it's additive.

- R10 [PROPERTY]: 50 seeded random hash values (printable, including regex metacharacters such as
  `.+?*()[]`, so a naive `RegExp` replace fails the test). For each, spawn `verify.js --apps-dir <temp>`
  with no server, so all 13 calls fail and print their URLs. stdout and stderr must not contain the
  value, and the result lines must contain `<REACT_APP_HASH_DEV>`.

R7 is checked by `agent-verify e2e` itself, not a unit test.

## Authorization, data, security
- No auth surface changes. The values involved are public template values. `REACT_APP_HASH_DEV` in
  the template is a placeholder the mock ignores.
- The new notes print file paths only, never values.
- **Redaction (R10).** Today each result line prints its URL with `?hash=<REACT_APP_HASH_DEV>`, so
  a real `.env`'s dev token lands in `.agent/logs/` and CI logs. All output goes through one
  `say(line)` that replaces every occurrence of either app's `REACT_APP_HASH_DEV` value with
  `<REACT_APP_HASH_DEV>`. That covers the result lines, the `got:` response excerpts and error
  messages, so no `console.log` call sites are left to forget. Requests still use the real value.
  A hash value that happens to match other text would over-redact output. That's harmless, and only
  cosmetic.
- Falling back can't send requests anywhere new: both files' `REACT_APP_BASE_API_DEV` point at
  `localhost:3002`, and the check only ever uses the dev branch of `apiParser`.

## Failure modes
| Case | Today | After |
|---|---|---|
| sandbox masks `.env` | crash, `EACCES`, 0 calls | template values, note, 13 calls |
| `apps/student/.env` missing | student half skipped | student half from template, note |
| both files missing for an app | crash (admin) / skip (student) | clear exit 1 (admin) / skip (student) |
| `.env` lacks a required key | 13 `undefined/...` failures | exit 1 naming app and keys |
| real `.env` present and readable | used | used (unchanged) |

## Production actions
None. Nothing here deploys or touches a hosted service.

## Formal model
Not warranted. The selection has no states or concurrency.
