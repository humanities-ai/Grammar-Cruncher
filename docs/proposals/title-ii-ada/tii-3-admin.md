### D-<n>: Must the instructor app (`apps/admin`) also meet WCAG 2.1 AA, or only the student app?            [blocks: T10-T14, M3]  [reversible: yes]
**Why it matters now:** Admin is 5 of 17 tasks, about a third of the effort (an estimate). Leaving it out saves that time. If admin is legally in scope, a complaint about it after 2027-04-26 is an exposure.
**Context:**
- The 2024 rule covers web content a public entity "provides or makes available" and does not exempt staff tools. That is our reading, not counsel's: confirm with UF's ADA office.
- TAs who use admin may themselves be students.
- Admin audit (design.md "Audit baseline"): no blockers, about 13 major findings, mostly in `src/components/`. Text contrast and form grouping already pass.

**Options:**
  A. Both apps, student first. All of T1-T17; admin adds about 6-10 dev days (estimated from the audit).
  B. Student only now; admin in a later spec. M3 is dropped and the ACR covers the student app only. An instructor or TA who uses assistive tech stays blocked in places.
  (C. defer: default A, with the admin tasks queued after M2.)

**Recommendation:** A because the rule has no staff-tool exemption and admin's fixes sit mostly in shared components. Confidence: medium.
  What would change it: UF's ADA office saying instructor tools are handled by individual Title I accommodation. If it turns out wrong: the admin work was done early, not wasted.
**Timeline impact:** A: M3 lands about 2 weeks after M2 (estimate). B: none now; admin work moves to a later spec.
