# T19 test-writer: open question for the lead to file

### D-<n>: May T19 add `aria-invalid` / `aria-describedby` pass-through props to `components/AutoComplete/Dropdown.jsx`, which T19 doesn't own?            [blocks: T19 implementer (R24)]  [reversible: yes]
**Why it matters now:** T19's R24 test (`e2e/tests/admin/a11y/forms.spec.ts`, "a11y R24 …") asserts
`aria-invalid="true"` and `aria-describedby` on the course field. The `<input>` it checks is rendered by
react-autosuggest inside `components/AutoComplete/Dropdown.jsx` (`inputProps`, lines 32-41). The assignment
form can't set attributes on that input without a change to that file.
**Context:**
- plan.md "Ownership map": T19 owns `components/{CheckboxInput,RadioInput,SingleInput,Textarea,DatePicker,Dropdown,FormContainer,DataList,PartOfSpeech}/`.
  `components/Dropdown/` is the plain `<select>`, not the AutoComplete. `components/AutoComplete/` belongs to T12
  (done), and `AutoComplete/Dropdown.jsx` goes to T20 after T14 (D-31 A).
- plan.md T19 implementation notes: "the inputs render `aria-invalid` and `aria-describedby`". They don't name
  the AutoComplete, though the only invalid field at GeneralInfo is the course AutoComplete
  (`forms/assignments/GeneralInfo.jsx`; `index.js:107-137`).
- Tasks run serially, and T20 runs after T19, so an edit by T19 can't conflict with it (as with D-25).
**Options:**
  A. T19 adds two optional props (`invalid`, `describedBy`) to `AutoComplete/index` and `Dropdown.jsx`, passed
     through `inputProps` (about 6 lines). T20 inherits them. No change to `updateSearch` or the `controlUpdate`
     payloads.
  B. T19 wraps the AutoComplete in GeneralInfo and sets the attributes on the input from outside (a ref and
     `setAttribute`). No foreign file changes, but the attributes live outside React and can go stale on re-render.
  (C. defer: T19 parks R24, and T20 takes it on. That slips R24 to S13.)
**Recommendation:** A, because it's a small, additive prop pass-through on a component nobody else is editing
right now, and it's the React way. Confidence: high.
  What would change it: T20's worktree already being open on `Dropdown.jsx`. If it turns out wrong: T20's
  reviewer sees the props; reverting is one hunk.
**Timeline impact:** A: none. B: none. C: R24 moves to S13.
