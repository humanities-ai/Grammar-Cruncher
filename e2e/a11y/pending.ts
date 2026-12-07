// D-1 rule baseline (decisions.md). Key: `<app>/<state>@<width>`. One axe rule ID per line, with
// the task expected to remove it and the audit row. Lines are only ever removed; must be empty at M4.
// Taken by T2 (2026-12-07) from two full runs of `npm run test:e2e -- -g a11y` that agreed.
export const PENDING: Readonly<Record<string, readonly string[]>> = {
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
