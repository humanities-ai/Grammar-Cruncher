// Pure helpers for Recycle Vocab paging. Spec: docs/specs/vocab-recycle/
// (R10 settings rule, R14-R17 paging). No imports; nothing here touches
// Math.random except basketOrder's default, so paging never reshuffles.

const WHOLE_NUMBER = /^[0-9]+$/;

// A count is null (basket doesn't page), a number 1-50, or INVALID.
const INVALID = -1;
const readCount = (value) => {
  if (value === null || value === undefined) return null;
  let n = value;
  if (typeof value === "string" && WHOLE_NUMBER.test(value)) n = Number(value);
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 50) return INVALID;
  return n;
};

// R10: { order, counts: { wer, was, grabBag } } when on, otherwise null.
// Passage and free-form assignments have no vocab, so they are always null (R16).
export const readRecycle = (assignment) => {
  if (!assignment || !assignment.vocab) return null;
  const { recycle, recycleorder, recyclenoun, recycleverb, recyclemodifier } = assignment;
  if (!(recycle === 1 || recycle === true || recycle === "1")) return null;
  if (recycleorder !== "list" && recycleorder !== "shuffle") return null;
  const wer = readCount(recyclenoun);
  const was = readCount(recycleverb);
  const grabBag = readCount(recyclemodifier);
  if (wer === INVALID || was === INVALID || grabBag === INVALID) return null;
  if (wer === null && was === null && grabBag === null) return null;
  return { order: recycleorder, counts: { wer, was, grabBag } };
};

// R15: identity for "list"; one Fisher-Yates permutation (of a copy) for "shuffle".
export const basketOrder = (length, order, random = Math.random) => {
  const indices = Array.from({ length }, (_, i) => i);
  if (order !== "shuffle") return indices;
  for (let i = length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }
  return indices;
};

// One page of an order. start and end are 1-based and inclusive, for display.
export const pageView = (order, page, count) => {
  const total = order.length;
  const pages = Math.ceil(total / count);
  const from = page * count;
  const indices = order.slice(from, from + count);
  return { indices, start: from + 1, end: from + indices.length, total, pages };
};

export const nextPage = (page, pages) => (page + 1) % pages;

// R12, R17: the words to render and the footer. A basket that doesn't page
// returns the very same array and a null footer.
export const basketView = (words, count, order, page) => {
  if (count == null || words.length <= count) return { words, footer: null };
  const pages = Math.ceil(words.length / count);
  const view = pageView(order, page % pages, count);
  return {
    words: view.indices.map((i) => words[i]),
    footer: { start: view.start, end: view.end, total: view.total, pages: view.pages },
  };
};
