// D-1 rule baseline (decisions.md). Key: `<app>/<state>@<width>`. One axe rule ID per line, with
// the task expected to remove it and the audit row. Lines are only ever removed; must be empty at M4.
// Taken by T2 (2026-12-07) from two full runs of `npm run test:e2e -- -g a11y` that agreed.
export const PENDING: Readonly<Record<string, readonly string[]>> = {};
