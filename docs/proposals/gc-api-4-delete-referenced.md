### D-4: What should happen when a module or section that assignments use is deleted?            [blocks: nothing, can take the default]  [reversible: yes]
**Why it matters now:** R6 copies the mock: the assignment survives with `module: null`. Admin's edit page then appears to crash, and production makes that a real instructor problem.
**Context:**
- `apps/admin/src/pages/assignments/EditAssignment.jsx:26,34,43` reads `assignment.course.id`, `.module.name` and `.section.name` unguarded in `componentDidMount`.
- Neither app has an error boundary (grep), so the throw should blank the whole admin app. Read from the code, not run.
- The assignment form sends no `moduleid` when none is chosen (`forms/assignments/index.js:62`), so saved assignments can reach this too.
- Same behaviour against the mock today, so gc-api doesn't cause it.
**Options:**
  A. Keep R6 as written and file a small separate admin bugfix with null guards. No contract change; the crash stays until that lands.
  B. gc-api refuses with 409 while assignments reference it. Prevents new cases, but differs from the mock, needs D-1's alert, and doesn't fix imported data.
  C. Keep R6 and accept the crash. No work; students are unaffected.
**Recommendation:** A, because the bug is in admin and only a guard there covers every path. Confidence: medium.
  What would change it: instructors expecting deletes to be blocked. If it turns out wrong: B is one added check.
**Timeline impact:** none for gc-api; the bugfix should land before M4.
