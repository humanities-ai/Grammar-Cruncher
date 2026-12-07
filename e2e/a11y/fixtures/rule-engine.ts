// Rule Engine fixtures for the a11y specs. The e2e stack never starts the Rule Engine (stack.ts
// points both apps at NO_RULE_ENGINE), so a state that needs its answers routes them here from
// synthetic JSON built from seed words. Shapes: apps/student/ARCHITECTURE.md §5 "What the Rule
// Engine returns". No paid API is ever called.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, Route } from '@playwright/test';
import { NO_RULE_ENGINE } from '../../stack';

const load = (file: string) => JSON.parse(readFileSync(join(__dirname, file), 'utf8'));

export const WORD_INFO: Record<string, unknown> = load('word-info.json');
export const PARADIGM: Record<string, unknown> = {
  ...load('paradigm-noun.json'),
  ...load('paradigm-verb.json'),
};
const TRANSLATIONS: Record<string, string> = load('translate.json');
export const EXAMPLES: { de: string; en: string }[] = load('examples.json').examples;

export type RuleEnginePath = 'word-info' | 'paradigm' | 'translate' | 'examples';

// What the fixture route answers with for a text it has no entry for; deterministic, so a ready
// check can wait for it.
export const translationFor = (text: string) => TRANSLATIONS[text] ?? `EN: ${text}`;

export interface RuleEngineRequest {
  path: RuleEnginePath;
  query: string;
}

export type RuleEngineOverride = (query: string) => { status?: number; json: unknown };

const RULE_ENGINE = new RegExp('^' + NO_RULE_ENGINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
// Cross-origin: the apps run on other ports, so the response carries a CORS header.
const CORS = { 'access-control-allow-origin': '*' };

function answer(path: RuleEnginePath, query: string): { status?: number; json: unknown } {
  switch (path) {
    case 'word-info':
      return { json: WORD_INFO[query] ?? { spelling: query, tokens: [] } };
    case 'paradigm':
      return { json: PARADIGM[query] ?? { type: 'unsupported' } };
    case 'translate':
      return { json: { translation: translationFor(query), error: null } };
    case 'examples':
      return { json: { examples: EXAMPLES, query } };
  }
}

// Answers the four Rule Engine paths from the fixtures (or `overrides`). Returns the requests it
// answered, in order, for call-count assertions.
export async function routeRuleEngine(
  page: Page,
  overrides: Partial<Record<RuleEnginePath, RuleEngineOverride>> = {},
): Promise<RuleEngineRequest[]> {
  const requests: RuleEngineRequest[] = [];
  await page.route(RULE_ENGINE, async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\//, '') as RuleEnginePath;
    if (!['word-info', 'paradigm', 'translate', 'examples'].includes(path)) {
      return route.fulfill({ status: 404, headers: CORS, contentType: 'application/json', body: '{}' });
    }
    const query = url.searchParams.get(path === 'word-info' || path === 'paradigm' ? 'spelling' : 'text') ?? '';
    requests.push({ path, query });
    const { status = 200, json } = (overrides[path] ?? ((q: string) => answer(path, q)))(query);
    return route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(json) });
  });
  return requests;
}

// "Rule Engine down", made deterministic: every call is refused at once, whatever happens to be
// listening on the e2e Rule Engine port. Returns the refused requests' URLs.
export async function blockRuleEngine(page: Page): Promise<string[]> {
  const refused: string[] = [];
  await page.route(RULE_ENGINE, (route) => {
    refused.push(route.request().url());
    return route.abort('connectionrefused');
  });
  return refused;
}

// Nothing but the local stack is reachable from these specs (as in failure-signal.spec.ts).
// Register it before the Rule Engine routes: the route registered last is tried first.
export async function localOnly(page: Page): Promise<void> {
  await page.route('**/*', (route) => {
    const { hostname } = new URL(route.request().url());
    return hostname === 'localhost' || hostname === '127.0.0.1' ? route.fallback() : route.abort();
  });
}
