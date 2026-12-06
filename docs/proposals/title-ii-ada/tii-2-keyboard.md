### D-<n>: How should a keyboard user place words and clauses in the student sentence builder?            [blocks: T5, T6]  [reversible: costly]
**Why it matters now:** This is the only blocker in the audit: today keyboard and screen-reader students cannot complete an assignment. Changing the model after T5 means redoing the property tests and the focus table.
**Context:**
- Clicking a word already selects it, and drag start calls the same `selectWord` (`ConstructSentence.jsx:181, 807`).
- Positions accept only drops (`:1320-1326`).
- `apps/student/ARCHITECTURE.md` §7 forbids simplifying the mousedown and index-correction logic.
- The unreachable 1.0 `accessibilityPlugin.js` did keyboard dragging on Muuri, which 2.0 dropped.

**Options:**
  A. Select, then place. Each position gets an always-present "Place *Hund* in position 2" button, and clauses get a "Move" mode. Reuses selection, shares one code path with drop, and also allows tap-to-place on touch screens, where HTML5 drag doesn't work. Adds a visible button per position. About 3-5 days.
  B. A per-word "Add to…" menu listing the positions. Slots are unchanged, but there are dozens of menus and more Tab stops, and clauses still need a mode. Similar effort.
  C. Revive `accessibilityPlugin.js`. Needs Muuri back and conflicts with HTML5 drag. Highest risk.

**Recommendation:** A because it reuses existing selection and keeps one placement path. Confidence: high.
  What would change it: a design rule against visible place buttons (then B). If it turns out wrong: the R5 property tests show it, and the swap stays inside T5-T6.
**Timeline impact:** A and B are similar. C adds about a week (a guess).
