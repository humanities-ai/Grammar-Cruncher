# Contract check runs without a readable .env — plan

Spec: `docs/specs/contract-env-fallback/` (requirements.md, design.md, tasks.md; approved by Trevor
2026-10-19, with R10 added). Integration branch: `ship/contract-env-fallback`. Base:
`feature-gc-2.0-ui` (`BASE_BRANCH` in `.kit/verify.env`; this repo has no main).

## Open questions

None of these blocks T1 from starting. The plan takes the default stated in each one, and the lead
or Trevor can overrule it before T1 merges.

1. **design.md's "no server running" premise for the R3 and R10 spawn tests doesn't match the code.**
   design.md says that with nothing listening, "all 13 calls fail and print their URLs". Today a
   connection error goes to the `catch` branch, which prints `e.message` ("fetch failed") and no
   URL. So R10's "result lines SHALL show `<REACT_APP_HASH_DEV>`" can't be observed without a
   server. There are two ways to fix it:
   - (a) the test runs its own zero-dependency echo server;
   - (b) T2 adds the URL to the `catch` line. That's an output change R8 doesn't list.

   **Default: (a).** T1 starts an in-process `http.createServer` on `127.0.0.1`, port 0 (ephemeral).
   It answers every request with `200` and `{"url": req.url}`. Then every shape check fails, every
   result line prints its URL, and every `got:` line echoes the hash, so R10 also covers `got:`
   redaction. Counting requests also proves the R4/R5 "before any fetch" claim (count 0). It stays
   inside one process, so it works in the sandbox. The spec doesn't change, only the test technique.
2. **R10 "for any value" can't hold for values that overlap the placeholder.** If
   `REACT_APP_HASH_DEV` is `HASH`, `_`, `<`, or `V>1`, then redacting puts the value back into the
   line, inside or right next to `<REACT_APP_HASH_DEV>`. For example, the value `V>1` comes back
   whenever `1` follows a redacted occurrence. **Default:** R10's generator draws values only from
   characters that aren't in the placeholder and don't change shape in a URL or in JSON: `a-z`,
   `0-9`, and `. + * ( ) [ ] { } | ^ $ - ~ !` (so a naive `RegExp` still fails). It excludes
   uppercase, `_`, `<`, `>`, `\`, `"`, `#`, `%`, `&`, `?`, `'`, space and non-ASCII. Length is 1–24.
   The real token is a placeholder or an alphanumeric token, so nothing practical is lost. If Trevor
   wants R10's wording narrowed to match, that's a one-line spec edit.
3. **Redaction is literal only (FYI).** A percent-encoded or JSON-escaped form of the hash in a
   `got:` excerpt wouldn't be redacted. The generator in 2 avoids those characters, so that case
   isn't tested either. That's harmless for the real token. Noted so nobody reads R10 as covering it.
4. **Stale text this spec leaves behind (follow-up, not plannable now).**
   - `AGENTS.md:119` (Testing paragraph): "Unit tests and `verify.js` read each app's `.env`". The
     open PR (`ship/student-ci-build-lint`) edits that paragraph, so T3 doesn't touch it. Fix it
     after that PR merges.
   - `.github/workflows/contract.yml:4`: the comment "reads both apps' .env files". The spec says
     `contract.yml` must not change, and it stays true in CI, which copies the templates to `.env`.
     Leave it.
5. **Red window on the integration branch.** After T1 merges, `agent-verify fast` is red on every
   run, not only for admin changes, because `EXTRA_FAST_CMD` runs the mock suite every time. Merge
   T2 right after T1, before anything else lands.

Nothing here needs a production action: no deploy, no hosted service, no dependency or lockfile
change. R7 is proven by `agent-verify e2e` on the integration branch, not in a worktree.

## Verification notes (per requirement)

| Req | Check | Task |
|---|---|---|
| R1 | `verify-env.test.js`: a regular `.env` plus an `.env.example` gives `{ file: <.env>, fallback: false }` | T1 writes, T2 passes |
| R2 | Same file: missing, mode `000` (skipped as root, named in the test title), symlink to `/dev/null`, directory. Each gives the template, with `reason` `missing` or `unreadable` | T1, T2 |
| R3 | Spawn `verify.js --apps-dir <tmp>` against the echo server. A `note:` line naming the app and its `.env.example` comes before the first `PASS`/`FAIL` line | T1, T2 |
| R4 | Spawn: admin with neither file exits 1, names both files, 0 requests. Student with neither prints the skip note and runs the 7 admin calls only | T1, T2 |
| R5 | `missingKeys` unit test (one blank, one absent; compared sorted), plus a spawn that exits 1 naming the app and keys, with 0 requests | T1, T2 |
| R6 | Seeded mulberry32 property test, 200 pairs: `loadEnv(envSource(d).file)` deep-equals the `.env` set | T1, T2 |
| R7 | `agent-verify e2e` (`scripts/contract.sh`) in the sandbox prints `13 passed, 0 failed` and both fallback notes | lead, after T2 merges |
| R8 | Pinned `loadEnv` cases (below). The `calls` table and `makeParser` are unchanged in `git diff feature-gc-2.0-ui -- apps/admin/mock-backend/verify.js` (review). R7's 13 passes | T1, T2, review |
| R9 | A grep for "reads both apps' `.env`" / "needs `.env`" in the owned docs and the `verify.js` header comes back empty. Each one describes the fallback | T2 (header), T3 |
| R10 | Seeded property test, 50 hash values (generator per open question 2) against the echo server. Neither stdout nor stderr contains the value, and every result line contains `<REACT_APP_HASH_DEV>` | T1, T2 |

There's no e2e test task. No user journey changes, and R7 *is* the existing e2e (`agent-verify e2e`),
which the lead runs.

**The shared interface T1 and T2 agree on.** It's pinned here so the test-writer and the implementer
don't diverge:
- `module.exports = { envSource, loadEnv, missingKeys }`. Requiring the file runs nothing
  (`if (require.main === module) main()`).
- `envSource(appDir)` returns:
  - `{ file: path.join(appDir, ".env"), fallback: false }` when the `.env` is usable;
  - `{ file: path.join(appDir, ".env.example"), fallback: true, reason: "missing" | "unreadable" }`
    when it isn't and the template exists;
  - `null` when neither exists.

  Tests don't assert `reason` when `fallback` is false.
- `missingKeys(env)` returns an array of the absent or empty keys among `REACT_APP_BASE_API_DEV`,
  `REACT_APP_DEV_VERSION` and `REACT_APP_HASH_DEV`. Tests compare it sorted.
- `--apps-dir <dir>`: admin is `<dir>/admin`, student is `<dir>/student`. The default is the real
  `apps/` (`path.join(__dirname, "..", "..")`).
- Output: notes are lines starting `note:`, on stdout, before any result line. The R4 and R5 errors
  name the app and the files or keys, and the tests read stdout and stderr together. Exit codes:
  - 1 for R4 (admin) and R5, before any request;
  - otherwise 0 only when every call passes.

**Test constraints.** These apply to T1 and to any reviewer:
- Every `.env` / `.env.example` a test touches lives under `fs.mkdtempSync(path.join(os.tmpdir(), …))`.
  Nothing points at `apps/*/.env`.
- `REACT_APP_BASE_API_DEV` in synthetic files is always the echo server's `http://127.0.0.1:<port>`,
  never `:3002`, so a dev stack running outside the sandbox can't be hit.
- No new dependency.

Sandbox reminders for every task:
- Never run `npm install` / `npm ci`.
- Prefix `PATH="$HOME/.local/share/mise/shims:$PATH"` if `node` is missing.
- Admin's `lint` only covers `src/`, so `mock-backend/` isn't linted. Use `node --check` for syntax.

## Tasks

### T1: Tests for env selection, required keys and redaction (test-writer)
- **goal:** Pin R1–R6, R8 and R10 in a new `node:test` file before `verify.js` changes, with no new
  dependency.
- **requirements:** R1, R2, R3, R4, R5, R6, R8, R10
- **owns:**
  - `apps/admin/mock-backend/test/verify-env.test.js` (new)
- **deps:** none
- **what:** The design.md test list, adjusted by open questions 1 and 2 and by the interface and
  constraints above.
  - Require `../verify.js` lazily, inside a helper each test calls, not at the top of the file. That
    way the pre-T2 failure shows up per test, with its real message.
  - R8 pins today's parser by reading the current `loadEnv`:
    - `K=v`, `K = v`, `K = "v"`, `K="a b"` give the expected values;
    - comment and blank lines are ignored;
    - `K=v # c` keeps `v # c`;
    - a lowercase key, or a key with a digit (e.g. `REACT_APP_V2`), is ignored;
    - a CRLF line ending is trimmed.
  - Print the PRNG seeds in the test names.
  - Size: about 200 lines.
- **verify:**
  - `node --check apps/admin/mock-backend/test/verify-env.test.js` passes (no syntax error).
  - `npm run test:mock -w gc-admin` fails. The 15 `server.test.js` tests still pass. Every new test
    fails because `verify.js` exports nothing and runs on require. In a fresh worktree that shows up
    as `ENOENT` (or `EACCES` under the mask) from today's top-level `loadEnv` on `apps/admin/.env`,
    or as `envSource is not a function`. That's the expected reason, not a test bug. Paste an
    excerpt.
  - `agent-verify fast` is red only at the `EXTRA_FAST_CMD` step.
- **risk:** low. Test-only, but under the `apps/admin/mock-backend/` risk path. The one hazard is a
  test reading a real `.env`, and the constraints above rule that out.

### T2: Env fallback, required-keys check and redacted output in verify.js (implementer)
- **goal:** `verify.js` picks each app's `.env` or `.env.example`, checks the required keys, redacts
  the hash in all output and exports its helpers. The 13 calls stay exactly as they are.
- **requirements:** R1, R2, R3, R4, R5, R8, R10, R9 (the header comment only)
- **owns:**
  - `apps/admin/mock-backend/verify.js`
- **deps:** T1
- **what:** The interface above.
  - `envSource` falls back on any `stat`/`access` failure. If `readFileSync` throws anyway, it falls
    back as `unreadable` (the race case in design.md).
  - Add the `--apps-dir` flag.
  - Send every printed line through one `say()` that redacts both apps' hash values with
    `split`/`join` (not `RegExp`). Requests keep the real value.
  - Update the header comment for R9.
  - `calls`, `makeParser` and the `PASS`/`FAIL` line format don't change, apart from the
    redaction.
  - No `server.js` / `seed.js` change and no dependency.
  - Size: about 100 changed lines.
- **verify:**
  - `agent-verify fast` is green. The mock step shows T1's tests passing, plus the same 15 server
    tests.
  - `node --check apps/admin/mock-backend/verify.js` passes.
  - Not in the worktree, done by the lead after merging: `agent-verify e2e` gives
    `13 passed, 0 failed` with both `note:` lines (R7).
- **risk:** medium. It's the only gate on the backend contract between both apps, and CI's
  `contract.yml` runs it. A wrong fallback rule could hide a real `.env` (R1/R6). A missed output
  path leaks the dev token into logs (R10). It sits on the `mock-backend/` risk path.

### T3: Docs describe the fallback (implementer)
- **goal:** The mock-backend README, the `contract.sh` comments and the AGENTS.md env bullet say that
  `verify.js` falls back to `.env.example`.
- **requirements:** R9
- **owns:**
  - `apps/admin/mock-backend/README.md` (lines 18–22 and 35, the `mock-backend:verify` paragraph and
    the "once each is copied to `.env`" sentence)
  - `scripts/contract.sh` (comment lines 7–9 only, no code)
  - `AGENTS.md`: only the "Data and environments" bullet that starts `` `.env` files are never
    committed`` (lines 136–142). **Not** the Testing paragraph (line 119), which the open PR edits.
- **deps:** T2. The wording must match T2's actual notes and flag, and fast is red until T2 lands.
- **what:** About 20 lines of prose. Say that the student half now runs from its template when its
  `.env` is missing, and is skipped only when neither file exists. Mention that the hash is redacted
  in output.
- **verify:**
  - `agent-verify fast` is green.
  - `bash -n scripts/contract.sh` passes.
  - `git diff -U0 feature-gc-2.0-ui -- scripts/contract.sh | grep -E '^[+-][^+-]' | grep -vE '^[+-]\s*#'`
    prints nothing (comment-only).
  - `agent-verify diff`: "Needs attention" lists only the `mock-backend/` and `scripts/contract.sh`
    risk paths, both explained by this spec.
- **risk:** low. Docs only. `scripts/contract.sh` is a risk path, but T3 changes comments only.

### Integration (lead, on `ship/contract-env-fallback`)
After T3 merges, run these in order, not alongside the dev stack:
1. `agent-verify e2e` (R7).
2. `agent-verify full`. Admin is affected, so this includes admin's production build. Run it
   sequentially; the box is small.
3. `agent-verify diff`, with its "Needs attention" items first in the hand-off.

## DAG

```mermaid
graph TD
  T1["T1 tests: verify-env.test.js<br/>(test-writer, low)"] --> T2["T2 verify.js<br/>(implementer, medium)"]
  T2 --> T3["T3 docs: mock-backend README,<br/>contract.sh comments, AGENTS.md env bullet<br/>(low)"]
  T2 --> E2E["lead: agent-verify e2e (R7)"]
  T3 --> INT["lead: agent-verify full + diff"]
  E2E --> INT
```
