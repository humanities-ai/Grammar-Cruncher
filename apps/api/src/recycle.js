"use strict";

// Verbatim from apps/admin/mock-backend/server.js:102-129 (vocab-recycle R10).

// R10: recycle settings are on only when every rule holds; anything else is the
// off form. Whole numbers are JSON integers or strings of decimal digits.
const RECYCLE_KEYS = ["recycle", "recycleorder", "recyclenoun", "recycleverb", "recyclemodifier"];
const RECYCLE_OFF = {
  recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null,
};

function recycleCount(v) {
  if (v === null || v === undefined) return { ok: true, n: null };
  let n;
  if (typeof v === "number" && Number.isInteger(v)) n = v;
  else if (typeof v === "string" && /^[0-9]+$/.test(v)) n = Number(v);
  else return { ok: false };
  return n >= 1 && n <= 50 ? { ok: true, n } : { ok: false };
}

function recycleFields(x) {
  const src = x || {};
  if (!(src.recycle === 1 || src.recycle === true || src.recycle === "1")) return { ...RECYCLE_OFF };
  if (src.recycleorder !== "list" && src.recycleorder !== "shuffle") return { ...RECYCLE_OFF };
  const counts = [src.recyclenoun, src.recycleverb, src.recyclemodifier].map(recycleCount);
  if (counts.some((c) => !c.ok) || counts.every((c) => c.n === null)) return { ...RECYCLE_OFF };
  return {
    recycle: 1,
    recycleorder: src.recycleorder,
    recyclenoun: counts[0].n,
    recycleverb: counts[1].n,
    recyclemodifier: counts[2].n,
  };
}

module.exports = { RECYCLE_KEYS, RECYCLE_OFF, recycleCount, recycleFields };
