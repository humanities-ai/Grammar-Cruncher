### D-5: What does production start with if nobody can produce a snapshot of the old content?            [blocks: nothing, can take the default]  [reversible: costly]
**Why it matters now:** A7 builds an importer for data nobody here has seen, and vm-deploy's cutover says "import or seed". Seeding production would show students demo content.
**Context:**
- Requirements Decision 4: migrate existing content "if it can be obtained". Nobody on the team has seen the old backend.
- The snapshot format copies the old API's GET shapes as inferred from the mock, unverified against the real thing.
- Agents may never contact the old host (AGENTS.md "Never"), so a person must make the snapshot.
- `export` and `seed` use the same snapshot code, so dropping `import` saves only part of A7.
**Options:**
  A. Keep the importer. With no snapshot, production starts empty and instructors author from scratch. `seed` is for CI and test only. You name someone to try a small sample export early, which tests the format.
  B. Seed production. Non-empty at launch, but fake courses are visible to real students.
  C. Drop `import` until a snapshot exists. Saves perhaps half a day; old content then needs new work later.
**Recommendation:** A, because it protects real content cheaply and keeps demo data out. Confidence: high.
  What would change it: the old content being confirmed lost (then C). If it turns out wrong: import can still run later on an empty database, but not over content authored since.
**Timeline impact:** none for M2. A late snapshot could move M4.
