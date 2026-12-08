// D-1 rule baseline (decisions.md). Key: `<app>/<state>@<width>`. One axe rule ID per line, with
// the task expected to remove it and the audit row. Lines are only ever removed; must be empty at M4.
// Taken by T2 (2026-12-07) from two full runs of `npm run test:e2e -- -g a11y` that agreed.
export const PENDING: Readonly<Record<string, readonly string[]>> = {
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
  'admin/alert-after-save@1280': [
    'color-contrast', // T10 (else T19) · 1.4.3 · pages/courses/Courses.jsx:113,136 disabled Edit/Delete spans
  ],
  'admin/alert-after-save@320': [
    'color-contrast', // T10 (else T19) · 1.4.3 · pages/courses/Courses.jsx:113,136 disabled Edit/Delete spans
  ],
};
