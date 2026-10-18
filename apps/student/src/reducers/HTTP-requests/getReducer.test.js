import reducer from "./getReducer";
import { GetActions } from "../../actions/types";

const { GET_SPECIFIC_ASSIGNMENT } = GetActions;
const initial = () => reducer(undefined, { type: "@@INIT" });

// ConstructSentence has no separate loading flag. It treats
// `!assignment || Array.isArray(assignment)` as "still loading" and renders a
// spinner, because getReducer seeds assignment as [] and the API replaces it
// with an object. Changing that initial value to {} makes the screen render
// against an empty assignment instead of waiting.
const isLoading = (assignment) => !assignment || Array.isArray(assignment);

describe("the array-vs-object loading gate", () => {
  it("seeds assignment as an array so the builder reads it as loading", () => {
    expect(Array.isArray(initial().assignment)).toBe(true);
    expect(isLoading(initial().assignment)).toBe(true);
  });

  it("stops looking like loading once a real assignment object arrives", () => {
    const loaded = reducer(initial(), {
      type: GET_SPECIFIC_ASSIGNMENT,
      payload: { id: "201", name: "Komplexe Sätze", position: [], vocab: null },
    });
    expect(Array.isArray(loaded.assignment)).toBe(false);
    expect(isLoading(loaded.assignment)).toBe(false);
    expect(loaded.assignment.id).toBe("201");
  });

  it("seeds the rule-engine slots as null so panels can distinguish empty from absent", () => {
    const s = initial();
    expect(s.wordInfo).toBeNull();
    expect(s.paradigm).toBeNull();
    expect(s.translation).toBeNull();
    expect(s.sentenceExamples).toBeNull();
  });
});
