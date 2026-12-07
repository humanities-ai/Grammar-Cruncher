// The e2e stack: its own ports and dataset, so it never touches the dev stack's data
// (scripts/dev.sh: mock 3002, admin 3000, student 3001) and can run beside it.
// See docs/specs/browser-e2e/design.md.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const ROOT = join(__dirname, '..');
export const PORTS = { admin: 3100, student: 3101, mock: 3102 };
// Nothing listens here: the apps take their documented "Rule Engine down" path even when a dev
// Rule Engine is up on :8000 (whose CORS allow-list would reject these origins anyway).
export const NO_RULE_ENGINE = 'http://localhost:3103';

export const URLS = {
  admin: `http://localhost:${PORTS.admin}`,
  student: `http://localhost:${PORTS.student}`,
  mock: `http://localhost:${PORTS.mock}`,
};
// Reseeded from mock-backend/seed.js whenever the suite starts the mock backend itself.
export const MOCK_DATA = join(ROOT, 'e2e/.data/mock.json');

// KEY = value lines from an app's .env.example. The real .env is never read: process env wins
// over it in CRA, so every value the dev server needs is set here.
function envExample(app: 'admin' | 'student'): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(join(ROOT, 'apps', app, '.env.example'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}

export function appEnv(app: 'admin' | 'student'): Record<string, string> {
  return {
    ...envExample(app),
    REACT_APP_BASE_API_DEV: URLS.mock,
    REACT_APP_DEV_HARDSET: 'false',
    REACT_APP_RULE_ENGINE_URL: NO_RULE_ENGINE,
    ...(app === 'admin' ? { REACT_APP_STUDENT_URL: URLS.student } : {}),
    PORT: String(PORTS[app]),
    HOST: '127.0.0.1',
    BROWSER: 'none',
    NODE_OPTIONS: '--openssl-legacy-provider',
    // The Node the repo pins (mise.toml), as scripts/dev.sh does.
    PATH: `${join(homedir(), '.local/share/mise/shims')}:${process.env.PATH}`,
  };
}
