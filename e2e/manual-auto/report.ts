// Joins the per-state parts into results.json and summary.md. A missing row is an error: the
// audit must never look complete when it is not.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INVENTORY } from '../a11y/inventory';
import { M10, M11, NAMING } from './extras';
import { COLUMNS, PARTS, commit, save, type Cell } from './lib';

export function report(chromium: string): string[] {
  const head = commit();
  const missing: string[] = [];
  const part = (id: string) => {
    const file = join(PARTS, `${id}.json`);
    const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    if (!data) missing.push(id);
    else if (data.commit !== head) missing.push(`${id} (recorded at ${data.commit}, not ${head})`);
    return data;
  };

  const states = INVENTORY.map((s) => {
    const data = part(`${s.app}-${s.name}`);
    const columns: Partial<Record<string, Cell>> = data?.columns ?? {};
    for (const column of COLUMNS) if (data && !columns[column]) missing.push(`${s.app}-${s.name} ${column}`);
    return { app: s.app, name: s.name, columns };
  });

  const manual: Record<string, unknown> = {
    M8: part('M8'),
    M10: M10.map(([app, name]) => ({ app, name, ...part(`M10-${app}-${name}`) })),
    M11: M11.map(([app, name]) => ({ app, name, ...part(`M11-${app}-${name}`) })),
  };
  for (const [id, list] of Object.entries(NAMING)) {
    manual[id] = { verdict: 'needs review', evidence: list.map((s) => `${s}-aria.txt`) };
  }
  for (let n = 1; n <= 9; n++) manual[`C${n}`] = part(`C${n}`);

  const versions = {
    chromium,
    playwright: require('@playwright/test/package.json').version as string,
  };
  const date = new Date().toISOString().slice(0, 10);
  save('results.json', JSON.stringify({ versions, commit: head, date, missing, states, manual }, null, 2));

  const lines = [
    '# T25 recorder summary',
    '',
    `Chromium ${versions.chromium}, Playwright ${versions.playwright}, commit ${head}, ${date}.`,
    `${states.length} states. Missing rows: ${missing.length ? missing.join(', ') : 'none'}.`,
    '',
    '## Counts per column',
    '',
    '| Column | P | F | ? |',
    '|---|---|---|---|',
  ];
  for (const column of ['kbd', '200', '400', 'spacing']) {
    const count = (v: string) => states.filter((s) => s.columns[column]?.verdict === v).length;
    lines.push(`| ${column} | ${count('P')} | ${count('F')} | ${count('?')} |`);
  }
  lines.push('', 'whc and aria cells are all "needs review".');

  // Grouped by reason, so one shared cause (a header, say) reads as one item.
  for (const verdict of ['F', '?'] as const) {
    const groups = new Map<string, Map<string, string[]>>();
    for (const state of states) {
      for (const [column, cell] of Object.entries(state.columns)) {
        for (const reason of cell!.reasons) {
          // A cell's reasons hold its failures and its doubts; only a doubt's wording says so.
          const isDoubt = DOUBT.test(reason);
          if (isDoubt !== (verdict === '?')) continue;
          const where = groups.get(reason) ?? new Map<string, string[]>();
          const key = `${state.app}/${state.name}`;
          where.set(key, [...(where.get(key) ?? []), column]);
          groups.set(reason, where);
        }
      }
    }
    lines.push('', `## ${verdict} by reason (${groups.size})`, '');
    for (const [reason, where] of [...groups].sort((a, b) => b[1].size - a[1].size)) {
      const list = [...where].map(([key, columns]) => `${key} (${columns.join(', ')})`).join('; ');
      lines.push(`- ${reason}`, `  - ${where.size} state(s): ${list}`);
    }
  }
  const resized = states.flatMap((s) =>
    Object.entries(s.columns).flatMap(([column, cell]) => cell!.notes.map((n) => `- ${s.app}/${s.name} ${column}: ${n}`)),
  );
  lines.push('', '## Notes', '', ...(resized.length ? resized : ['None.']), '');
  save('summary.md', lines.join('\n'));
  return missing;
}

const DOUBT = /^(walk stopped|focus changes only|focus indicator not read|has a pointer cursor|cannot tell whether|text lies wholly outside|page scrolls horizontally but no element)/;
