import reducer from "./assignmentReducer";
import { AssignmentActions } from "../../actions/types";

const { UPDATE_SENTENCE, RESET_ASSIGNMENT } = AssignmentActions;
const initial = () => reducer(undefined, { type: "@@INIT" });

// Mirrors ConstructSentence.posHasWords(): a slot counts as filled only when it
// holds a non-empty first entry. Consumers that skip this guard treat a cleared
// slot as if it still had a word.
const posHasWords = (slot) => !!slot && slot.text.length > 0 && slot.text[0] !== "";

describe("state.assignment.sentence", () => {
  it("is an object keyed by position index, not an array", () => {
    const state = initial();
    expect(Array.isArray(state.sentence)).toBe(false);
    expect(typeof state.sentence).toBe("object");
  });

  it("writes one position without disturbing the others", () => {
    let state = initial();
    state = reducer(state, { type: UPDATE_SENTENCE, position: 0, arr: ["die", "Professorin"], id: 0 });
    state = reducer(state, { type: UPDATE_SENTENCE, position: 2, arr: ["erklärt"], id: 2 });

    expect(state.sentence[0].text).toEqual(["die", "Professorin"]);
    expect(state.sentence[2].text).toEqual(["erklärt"]);
    expect(state.sentence[1]).toBeUndefined();
  });

  // The clear sentinel: updateSentence(idx, [""], idx) means "empty this slot",
  // not "insert an empty word". The reducer stores text: [] for it.
  it("treats an empty string as the clear sentinel and stores an empty array", () => {
    let state = initial();
    state = reducer(state, { type: UPDATE_SENTENCE, position: 0, arr: ["Buch"], id: 0 });
    expect(posHasWords(state.sentence[0])).toBe(true);

    state = reducer(state, { type: UPDATE_SENTENCE, position: 0, arr: [""], id: 0 });
    expect(state.sentence[0].text).toEqual([]);
    expect(posHasWords(state.sentence[0])).toBe(false);
  });

  it("keeps the position key after clearing, so the slot still renders", () => {
    let state = initial();
    state = reducer(state, { type: UPDATE_SENTENCE, position: 3, arr: [""], id: 3 });
    expect(state.sentence).toHaveProperty("3");
    expect(state.sentence[3].id).toBe(3);
  });

  it("reset drops the whole sentence — nothing is persisted", () => {
    let state = initial();
    state = reducer(state, { type: UPDATE_SENTENCE, position: 0, arr: ["Buch"], id: 0 });
    state = reducer(state, { type: RESET_ASSIGNMENT });
    expect(state.sentence).toEqual({});
    expect(state.positionsObj).toEqual({});
  });
});
