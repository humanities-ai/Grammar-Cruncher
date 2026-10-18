import reducer from "./dictionaryReducer";

const initial = () => reducer(undefined, { type: "@@INIT" });

// The options/selection idiom: every grammatical attribute is a pair of
// xOptions (legal values, which also render the radio group) and xSelection
// (always an array, even for single-select — checkboxes encode booleans as
// array length). The payload builders in postActions.js read them that way
// (`!weakSelection.length ? 0 : 1`, `genderSelection[0].toLowerCase()`), so a
// scalar slipping in breaks writes with no type error to warn you.
const walk = (node, path = [], hits = []) => {
  if (!node || typeof node !== "object" || Array.isArray(node)) return hits;
  for (const [key, value] of Object.entries(node)) {
    const here = [...path, key];
    if (key.endsWith("Options") || key.endsWith("Selection")) {
      hits.push([here.join("."), value]);
    }
    walk(value, here, hits);
  }
  return hits;
};

describe("options/selection idiom", () => {
  it("finds the attribute pairs in the initial state", () => {
    expect(walk(initial()).length).toBeGreaterThan(0);
  });

  it("every xOptions and xSelection is an array", () => {
    walk(initial()).forEach(([path, value]) => {
      expect(Array.isArray(value)).toBe(true);
      if (!Array.isArray(value)) throw new Error(`${path} is not an array`);
    });
  });

  it("every xSelection starts empty", () => {
    walk(initial())
      .filter(([path]) => path.endsWith("Selection"))
      .forEach(([, value]) => expect(value).toHaveLength(0));
  });

  it("every xOptions offers at least one legal value", () => {
    walk(initial())
      .filter(([path]) => path.endsWith("Options"))
      .forEach(([, value]) => expect(value.length).toBeGreaterThan(0));
  });
});
