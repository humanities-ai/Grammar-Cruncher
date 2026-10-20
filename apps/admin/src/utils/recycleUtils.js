// Vocab Recycle, admin side (docs/specs/vocab-recycle): R0, R3, R4, R5, R6, R10.
// No optional chaining and no `??`: react-scripts 3.0.1.

const MIN_COUNT = 1;
const MAX_COUNT = 50;
const ORDERS = ["list", "shuffle"];
const DIGITS = /^[0-9]+$/;

const OFF = () => ({
  recycle: 0,
  recycleorder: null,
  recyclenoun: null,
  recycleverb: null,
  recyclemodifier: null
});

// R0: an explicit "true" or "false" wins; otherwise Recycle is available
// exactly when the build talks to the dev API.
export const recycleAvailable = (env = process.env) => {
  const flag = env.REACT_APP_RECYCLE_VOCAB;
  if (flag === "true") return true;
  if (flag === "false") return false;
  return env.NODE_ENV === "development" || env.REACT_APP_DEV_HARDSET === "true";
};

// Returns null for a blank count, the number for a valid one, undefined for an invalid one.
const readCount = value => {
  if (value === null || value === undefined) return null;
  let n;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && DIGITS.test(value)) n = parseInt(value, 10);
  else return undefined;
  if (!Number.isInteger(n) || n < MIN_COUNT || n > MAX_COUNT) return undefined;
  return n;
};

// R10: the shared rule. Anything that isn't a complete, valid setting is the off form.
export const normalizeRecycle = a => {
  const on = a.recycle === 1 || a.recycle === true || a.recycle === "1";
  if (!on || ORDERS.indexOf(a.recycleorder) === -1) return OFF();
  const noun = readCount(a.recyclenoun);
  const verb = readCount(a.recycleverb);
  const modifier = readCount(a.recyclemodifier);
  if (noun === undefined || verb === undefined || modifier === undefined) return OFF();
  if (noun === null && verb === null && modifier === null) return OFF();
  return {
    recycle: 1,
    recycleorder: a.recycleorder,
    recyclenoun: noun,
    recycleverb: verb,
    recyclemodifier: modifier
  };
};

// R4: the five fields to save. Counts are trimmed first, matching recycleCountError.
export const recyclePayload = form => {
  if (form.typeSelection[0] !== "vocab list" || !form.recycle.length) {
    return OFF();
  }
  const count = s => {
    const t = String(s).trim();
    return t === "" ? null : t;
  };
  return normalizeRecycle({
    recycle: 1,
    recycleorder: form.recycleOrderSelection[0],
    recyclenoun: count(form.recycleCounts.noun),
    recycleverb: count(form.recycleCounts.verb),
    recyclemodifier: count(form.recycleCounts.modifier)
  });
};

// R0: nothing at all goes into the request body when Recycle is unavailable.
export const recycleBodyFields = (form, env = process.env) =>
  recycleAvailable(env) ? recyclePayload(form) : {};

// R5: the edit form's values for a saved assignment.
export const recycleFormFromAssignment = a => {
  const n = normalizeRecycle(a);
  if (!n.recycle) {
    return {
      recycle: [],
      recycleOrderSelection: ["list"],
      recycleCounts: { noun: "8", verb: "8", modifier: "8" }
    };
  }
  const str = v => (v === null ? "" : String(v));
  return {
    recycle: ["on"],
    recycleOrderSelection: [n.recycleorder],
    recycleCounts: {
      noun: str(n.recyclenoun),
      verb: str(n.recycleverb),
      modifier: str(n.recyclemodifier)
    }
  };
};

// R3: the alert text for the first bad count, or null.
export const recycleCountError = (recycle, counts) => {
  if (!recycle.length) return null;
  const baskets = [
    ["noun", "Wer? (nouns)"],
    ["verb", "Was? (verbs)"],
    ["modifier", "Modifiers"]
  ];
  let blanks = 0;
  for (let i = 0; i < baskets.length; i++) {
    const t = String(counts[baskets[i][0]]).trim();
    if (t === "") {
      blanks++;
    } else if (readCount(t) === undefined) {
      return `${baskets[i][1]} must be a whole number from 1 to 50, or blank.`;
    }
  }
  if (blanks === baskets.length) {
    return "Enter a number from 1 to 50 for at least one basket, or uncheck Recycle Vocab.";
  }
  return null;
};
