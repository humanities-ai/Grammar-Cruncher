// Tests for T18 of docs/specs/title-ii-ada/plan.md, "Builder: announcements, translation sequence
// guard, failure text". Written from the spec, before the change.
//
// R22: while Rule Engine responses for successive edits arrive in any order, the student app shows
// (and so announces) only the latest request's result, and makes no more Rule Engine calls than
// today. design.md "Announcer", "Sequence guard (R22)": `getTranslation` gets a sequence counter
// like `getExamples` has; only the latest response is dispatched.
//
// Exhaustive, not random (plan.md C5): every resolution order of 2 to 5 calls of
// `getTranslation(text_i)`, all issued before any response arrives (as fast edits do: no debounce).
// For each order:
// - every GET_TRANSLATION payload dispatched is call n's (the latest), and the last one is;
// - axios.get was called exactly n times, once per call, for that call's text (no added calls).
// Rejections: a rejected call n dispatches { translation: null, error: true }; a rejected stale
// call dispatches nothing.
//
// axios is replaced by a stub whose `get` returns a promise the test settles by hand. Texts are
// synthetic, built from seed words.
import axios from "axios";
import { GetActions } from "../types";
import { getTranslation } from "./getActions";

jest.mock("axios", () => ({ get: jest.fn() }));

const { GET_TRANSLATION } = GetActions;

const TEXTS = [
  "Professorin",
  "Professorin erklären",
  "Professorin erklären Grammatik",
  "Professorin erklären Grammatik heute.",
  "Kind lesen Buch oft.",
];

// Every permutation of [0, n).
function permutations(n) {
  if (n === 1) return [[0]];
  const out = [];
  for (const rest of permutations(n - 1)) {
    for (let at = 0; at <= rest.length; at++) {
      out.push([...rest.slice(0, at), n - 1, ...rest.slice(at)]);
    }
  }
  return out;
}

// One deferred axios.get answer per call, in call order.
function stubAxios() {
  const pending = [];
  axios.get.mockReset();
  axios.get.mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        pending.push({ resolve, reject });
      })
  );
  return pending;
}

const answerFor = (i) => ({ translation: `translation ${i + 1}: ${TEXTS[i]}`, error: null });

// Lets every then/catch queued by a settled promise run.
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const translationPayloads = (dispatch) =>
  dispatch.mock.calls.map(([action]) => action).filter((a) => a && a.type === GET_TRANSLATION).map((a) => a.payload);

// Issues n calls, then settles them in `order`. `rejected` is the set of call indices that fail.
async function run(n, order, rejected = new Set()) {
  const pending = stubAxios();
  const dispatch = jest.fn();
  const returned = [];
  for (let i = 0; i < n; i++) returned.push(getTranslation(TEXTS[i])(dispatch));
  expect(pending).toHaveLength(n);
  for (const i of order) {
    if (rejected.has(i)) pending[i].reject(new Error(`synthetic network error ${i + 1}`));
    else pending[i].resolve({ data: answerFor(i) });
    await flush();
  }
  await Promise.all(returned);
  return dispatch;
}

// Runs `check` and, on failure, names the case it failed on.
async function inCase(label, check) {
  try {
    await check();
  } catch (e) {
    e.message = `${label}\n${e.message}`;
    throw e;
  }
}

const describeOrder = (order) => order.map((i) => i + 1).join(" then ");

describe("getTranslation sequence guard (R22)", () => {
  for (let n = 2; n <= 5; n++) {
    const orders = permutations(n);

    test(`${n} calls, all ${orders.length} resolution orders: only call ${n}'s translation is dispatched, and axios.get ran ${n} times`, async () => {
      expect(orders).toHaveLength([1, 1, 2, 6, 24, 120][n]);
      for (const order of orders) {
        await inCase(`n=${n}, responses arrive ${describeOrder(order)}`, async () => {
          const dispatch = await run(n, order);

          // No added Rule Engine call: one GET per getTranslation, each for its own text.
          expect(axios.get).toHaveBeenCalledTimes(n);
          axios.get.mock.calls.forEach(([url], i) => {
            expect(url).toContain(`/translate?text=${encodeURIComponent(TEXTS[i])}`);
          });

          const payloads = translationPayloads(dispatch);
          expect(payloads.length).toBeGreaterThan(0);
          // The last dispatched payload is the latest call's...
          expect(payloads[payloads.length - 1]).toEqual(answerFor(n - 1));
          // ...and no stale translation was ever dispatched (so never shown or announced).
          expect(payloads).toEqual(payloads.map(() => answerFor(n - 1)));
        });
      }
    });

    test(`${n} calls, all ${orders.length} resolution orders: a rejected call ${n} dispatches { translation: null, error: true }`, async () => {
      for (const order of orders) {
        await inCase(`n=${n}, call ${n} rejects, responses arrive ${describeOrder(order)}`, async () => {
          const dispatch = await run(n, order, new Set([n - 1]));
          expect(axios.get).toHaveBeenCalledTimes(n);
          const payloads = translationPayloads(dispatch);
          expect(payloads.length).toBeGreaterThan(0);
          expect(payloads[payloads.length - 1]).toEqual({ translation: null, error: true });
          // Stale successes were never dispatched either.
          expect(payloads).toEqual(payloads.map(() => ({ translation: null, error: true })));
        });
      }
    });

    test(`${n} calls, all ${orders.length} resolution orders, each stale call rejected in turn: the stale rejection dispatches nothing`, async () => {
      for (let stale = 0; stale < n - 1; stale++) {
        for (const order of orders) {
          await inCase(`n=${n}, stale call ${stale + 1} rejects, responses arrive ${describeOrder(order)}`, async () => {
            const dispatch = await run(n, order, new Set([stale]));
            expect(axios.get).toHaveBeenCalledTimes(n);
            const payloads = translationPayloads(dispatch);
            // Only call n's translation, whenever the stale rejection arrived.
            expect(payloads).not.toContainEqual({ translation: null, error: true });
            expect(payloads.length).toBeGreaterThan(0);
            expect(payloads[payloads.length - 1]).toEqual(answerFor(n - 1));
          });
        }
      }
    });
  }
});
