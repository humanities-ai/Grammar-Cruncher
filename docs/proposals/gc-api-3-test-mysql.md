### D-3: How do agents get a throwaway MySQL to test against?            [blocks: A3, A4, A5, A7, A8]  [reversible: yes]
**Why it matters now:** Five of the ten tasks verify against real MySQL, and without one agents can't prove them. This also decides what `/web-ship` or `/hawthorne` must have approved up front.
**Context:**
- This box has no `mysqld`. `docker` is installed and `/etc/group` lists trevorgross, but inside Claude Code's sandbox the socket answers "permission denied" (checked 2026-11-09).
- `libaio` isn't in the linker cache, so MySQL's official tarball probably won't start (guess, not tried).
- Agents never push (WEB-RULES), so CI-only means you push for every test run.
- Docker socket access is equivalent to root on this box.
**Options:**
  A. `scripts/test-db.sh` starts a disposable `mysql:8.4` on `127.0.0.1`, runs the suites and removes it. Agents run only that script outside the sandbox, each run approved or pre-approved. CI runs it too. Costs the permission grant.
  B. CI only. No grant, but slow iteration, and you become the test loop.
  C. MySQL from a tarball in a temp directory. No Docker, but unproven here and not the same build as production.
**Recommendation:** A, because it is the only option giving agents a fast loop on the production image. Confidence: high.
  What would change it: not wanting agents near the socket at all (then B). If it turns out wrong: withdraw the grant and use B.
**Timeline impact:** A none; B adds a push-and-wait per DB task; C adds setup time (unknown).
