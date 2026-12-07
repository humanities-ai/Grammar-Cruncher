// D-1 rule baseline (decisions.md). Key: `<app>/<state>@<width>`. One axe rule ID per line, with
// the task expected to remove it and the audit row. Lines are only ever removed; must be empty at M4.
// Taken by T2 (2026-12-07) from two full runs of `npm run test:e2e -- -g a11y` that agreed.
export const PENDING: Readonly<Record<string, readonly string[]>> = {
  'student/builder-empty@1280': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__clause-source, .cs__strip-empty, .cs__log-empty
  ],
  'student/builder-empty@320': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__clause-source, .cs__strip-empty, .cs__log-empty
  ],
  'student/builder-word-selected@1280': [
    'aria-prohibited-attr',        // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',              // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
    'scrollable-region-focusable', // T7 · 2.1.1 · the Word Info aside scrolls (noun table) with nothing focusable in it
  ],
  'student/builder-word-selected@320': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-verb-selected@1280': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-verb-selected@320': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-filled@1280': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-filled@320': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-rule-engine-down@1280': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-stub, .cs__clause-source, .cs__strip-empty, .cs__log-empty
  ],
  'student/builder-rule-engine-down@320': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-stub, .cs__clause-source, .cs__strip-empty, .cs__log-empty
  ],
  'student/builder-chip-edit@1280': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
    'label',          // T6 · 4.1.2 · CS:764 .cs__chip-input has no label (T6 adds "Edit word, position {n}")
  ],
  'student/builder-chip-edit@320': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
    'label',          // T6 · 4.1.2 · CS:764 .cs__chip-input has no label (T6 adds "Edit word, position {n}")
  ],
  'student/builder-staged-clause@1280': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-staged-clause@320': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-locked-clause@1280': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-locked-clause@320': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-placed-clause@1280': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-placed-clause@320': [
    'color-contrast', // T4 · 1.4.3 · constructSentence.scss: .cs__info-translation, .cs__strip-empty, .cs__log-empty (and .cs__clause-source when shown)
  ],
  'student/builder-practice@1280': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__clause-source, .cs__strip-empty, .cs__log-empty
  ],
  'student/builder-practice@320': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__clause-source, .cs__strip-empty, .cs__log-empty
  ],
  'student/builder-passage@1280': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__clause-source, .cs__strip-empty, .cs__log-empty
  ],
  'student/builder-passage@320': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__clause-source, .cs__strip-empty, .cs__log-empty
  ],
  'student/builder-recycle@1280': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__clause-source, .cs__strip-empty, .cs__log-empty, Recycle buttons
  ],
  'student/builder-recycle@320': [
    'aria-prohibited-attr', // T7 · 4.1.2 · CS:1291 aria-label on the .cs__field div (flagged while the field is empty)
    'color-contrast',       // T4 · 1.4.3 · constructSentence.scss: .cs__clause-source, .cs__strip-empty, .cs__log-empty, Recycle buttons
  ],
  'admin/dictionary-filters@1280': [
    'aria-required-attr', // T12 · 4.1.2 · SearchFilter: role="heading" filter categories miss a required ARIA attribute
  ],
  'admin/dictionary-filters@320': [
    'aria-required-attr', // T12 · 4.1.2 · SearchFilter: role="heading" filter categories miss a required ARIA attribute
  ],
  'admin/dictionary-suggestions@1280': [
    'aria-input-field-name',  // T12 · 4.1.2 · AutoComplete/Search.jsx:32-38 suggestion listbox has no name
    'aria-required-attr',     // T12 · 4.1.2 · AutoComplete/Search.jsx (react-autosuggest): the role=combobox container misses a required ARIA attribute
    'aria-required-children', // T12 · 1.3.1 · AutoComplete/Search.jsx suggestion listbox structure
  ],
  'admin/dictionary-suggestions@320': [
    'aria-input-field-name',  // T12 · 4.1.2 · AutoComplete/Search.jsx:32-38 suggestion listbox has no name
    'aria-required-attr',     // T12 · 4.1.2 · AutoComplete/Search.jsx (react-autosuggest): the role=combobox container misses a required ARIA attribute
    'aria-required-children', // T12 · 1.3.1 · AutoComplete/Search.jsx suggestion listbox structure
  ],
  'admin/dictionary-bulk-looked-up@1280': [
    'select-name', // T19 · 4.1.2 · pages/dictionary/BulkAddWords.jsx Override POS selects have no label
  ],
  'admin/dictionary-bulk-looked-up@320': [
    'select-name', // T19 · 4.1.2 · pages/dictionary/BulkAddWords.jsx Override POS selects have no label
  ],
  'admin/courses@1280': [
    'color-contrast', // T10 (else T19) · 1.4.3 · pages/courses/Courses.jsx:113,136 disabled Edit/Delete spans
  ],
  'admin/courses@320': [
    'color-contrast', // T10 (else T19) · 1.4.3 · pages/courses/Courses.jsx:113,136 disabled Edit/Delete spans
  ],
  'admin/vocablist-filters@1280': [
    'aria-required-attr', // T12 · 4.1.2 · SearchFilter: role="heading" filter categories miss a required ARIA attribute
  ],
  'admin/vocablist-filters@320': [
    'aria-required-attr', // T12 · 4.1.2 · SearchFilter: role="heading" filter categories miss a required ARIA attribute
  ],
  'admin/dictionary-modal@1280': [
    'button-name', // T12 · 4.1.2 · DictionaryModal:58 icon-only close button
  ],
  'admin/dictionary-modal@320': [
    'button-name', // T12 · 4.1.2 · DictionaryModal:58 icon-only close button
  ],
  'admin/assignments-filters@1280': [
    'aria-required-attr', // T12 · 4.1.2 · SearchFilter: role="heading" filter categories miss a required ARIA attribute
  ],
  'admin/assignments-filters@320': [
    'aria-required-attr', // T12 · 4.1.2 · SearchFilter: role="heading" filter categories miss a required ARIA attribute
  ],
  'admin/assignments-add-step-4@1280': [
    'button-name', // T12 · 4.1.2 · PositionCard:31-38 icon-only move/delete buttons
  ],
  'admin/assignments-add-step-4@320': [
    'button-name', // T12 · 4.1.2 · PositionCard:31-38 icon-only move/delete buttons
  ],
  'admin/modal-preview@1280': [
    'button-name', // T12 · 4.1.2 · ModalPreview:30 icon-only close button
  ],
  'admin/modal-preview@320': [
    'button-name', // T12 · 4.1.2 · ModalPreview:30 icon-only close button
  ],
  'admin/alert-after-save@1280': [
    'color-contrast', // T10 (else T19) · 1.4.3 · pages/courses/Courses.jsx:113,136 disabled Edit/Delete spans
  ],
  'admin/alert-after-save@320': [
    'color-contrast', // T10 (else T19) · 1.4.3 · pages/courses/Courses.jsx:113,136 disabled Edit/Delete spans
  ],
};
