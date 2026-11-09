### D-2: Who counts as an instructor at launch, given UF documents no department attribute?            [blocks: A6, vm-deploy D4 env file]  [reversible: yes]
**Why it matters now:** You chose "LLC department" on 2026-10-28 (requirements, Decision 7). New facts may make that unbuildable as written, and R14 fixes the rule's shape.
**Context:**
- UF's SSO page names `primary-affiliation` (Staff, Student, Guest, Faculty; `STAFF|FACULTY` in its example), `mail`, `glid` and multivalued `UFAD_Groups`. It names no department attribute and says SP-unique data isn't supported. Not a full catalog, so UF IAM must confirm.
- The draft's R14 compares exact lowercase values, so `FACULTY` would never match.
- Guess: grad TAs may have primary affiliation Student, so an affiliation test could exclude them.
- The rule lets every LLC instructor edit the shared dictionary, Spanish and French included.
**Options:**
  A. Launch on the `GC_INSTRUCTORS` allow-list. Keep one configurable header-plus-values rule, case-insensitive, off until values are known; it takes a department or a UFAD group with no code change.
  B. Require the department rule before launch. Matches the decision, but blocks cutover on UF's answer.
  C. Allow-list only. Simplest; each instructor needs an env edit and restart.
**Recommendation:** A, because code and launch stop depending on UF's answer. Confidence: medium.
  What would change it: UF IAM confirming a department attribute covering TAs (then enable it). If it turns out wrong: a config change.
**Timeline impact:** A none; B moves M4 by UF's response time (unknown); C none.
