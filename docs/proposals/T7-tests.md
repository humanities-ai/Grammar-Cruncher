# T7 test-writer: two questions for the lead (title-ii-ada, S5)

Written by the T7 test-writer during an unattended run. Both are reversible. The tests already use
the default named in each brief, so nothing is parked.

### D-?: When an operation leaves nothing staged, what is "the clause input" focus successor?            [blocks: T7]  [reversible: yes]
**Why it matters now:** design.md's focus table sends focus to "the clause input" after Discard staged clause, and after Delete clause when no other clause is left. But `#staged-clause-input` only exists while a clause is staged, and both operations can leave nothing staged. A test has to pick an element.
**Context:**
- design.md:173-174: "Discard staged clause | the clause input"; "Delete clause | ..., else the clause input".
- ConstructSentence.jsx:355-364 and 1340-1372: with nothing staged, the "Clause" button (`.cs__clause-source`) renders in the input's place, and activating it opens and focuses `#staged-clause-input`.
- Discarding the locked staged clause ("Delete this clause" on the staged tile) calls `handleDiscardStaged` (CS:1051-1053). The tests treat it as Discard.
**Options:**
  A. If a clause is still staged, use `#staged-clause-input`. Otherwise use the "Clause" button, which replaces the input. It needs no new behaviour.
  B. Discard and Delete reopen an empty staged clause, so a real input exists. This changes the builder's state machine and is a §7 risk.
  C. Defer. The tests use A.
**Recommendation:** A, because it's the only option that doesn't change behaviour, and the Clause button is the control that occupies the input's place. Confidence: high.
  What would change it: a reading of design.md that intends a new empty clause after discard.
  If it turns out wrong: the T7 Discard and Delete tests fail against B. To fix, change one locator in `focus-builder.spec.ts`.
**Timeline impact:** none.

### D-?: Recycle's new name breaks two existing test lookups. Who updates them?            [blocks: T7 implementer]  [reversible: yes]
**Why it matters now:** plan.md T7 names each Recycle button "Recycle Vocab, {label}" (R16; `focus-builder.spec.ts` asserts the name contains "Recycle Vocab" and the basket label). Two existing test files find the buttons by today's name, and implementers may not edit test files.
**Context:**
- `e2e/a11y/builder.ts:133-134`: `getByRole('button', { name: \`Recycle ${basket} words\`, exact: true })`. T6's R5 property (`keyboard-clauses.spec.ts`) uses it.
- `e2e/a11y/inventory.ts:314`: `builder-recycle`'s `ready` waits for `getByRole('button', { name: 'Recycle Wer? words' })`. A substring match won't match "Recycle Vocab, Wer?", so the state's axe and structure tests would time out.
- No name can contain "Recycle Vocab" and also exactly equal "Recycle Wer? words".
**Options:**
  A. Change both lookups to accept the old and the new name, for example `name: new RegExp(\`^Recycle (${esc(basket)} words|Vocab, ${esc(basket)})$\`)`, in builder.ts, and the same for inventory.ts:314. Both still pass today. About 4 lines, made by the lead or a test-writer before the implementer starts.
  B. Use the new name only. T6's recycle runs fail until T7 lands.
  C. Defer. The implementer will hit the break, and stop.
**Recommendation:** A. It keeps every test green now and after T7. Confidence: high.
  What would change it: if the plan's name is dropped in favour of one that keeps "Recycle Wer? words" exactly. R16 then fails.
  If it turns out wrong: the T6 property or the `builder-recycle` axe state fails, and it's easy to spot.
**Timeline impact:** none for A; C costs one implementer round-trip.

Related, for the implementer and not a decision: the existing lookups `exportButton` (`/^Export/`), `copyButton` (`/^Copy/`) and inventory.ts's `'Copy sentence to clipboard'` require that the new aria-labels on Export and Copy keep starting with "Export" and "Copy", and that Copy's label still contains "Copy sentence to clipboard".
