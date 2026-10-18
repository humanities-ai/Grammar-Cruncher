import reducer from "./assignmentsReducer";
import { AssignmentsFormActions } from "../../actions/types";

const { ADD_ASSIGNMENT_POSITION, RESET_ASSIGNMENT_FORM } = AssignmentsFormActions;
const FACES = ["WHO", "WHAT", "WHERE", "WHEN", "HOW", "WHY"];
const initial = () => reducer(undefined, { type: "@@INIT" });

describe("assignment positions", () => {
  it("seeds exactly the six 5W1H faces, each used once", () => {
    const { positions } = initial();
    expect(positions).toHaveLength(6);
    expect(positions.map(p => p.mapping).sort()).toEqual([...FACES].sort());
  });

  it("gives every seeded position a help text and punctuation", () => {
    initial().positions.forEach(p => {
      expect(p.helpText).not.toBe("");
      expect(p.selectedOption).toBe("none");
    });
  });

  // The ECS contract: the student export groups slot text by mapping, and a
  // position whose mapping is not one of the six faces is silently dropped.
  // A seventh position is created blank, so it costs the student that slot
  // unless the instructor fills it in. This test pins the behaviour so a change
  // is deliberate rather than accidental.
  it("a seventh position is created with a BLANK mapping", () => {
    let state = initial();
    state = reducer(state, { type: ADD_ASSIGNMENT_POSITION });

    expect(state.positions).toHaveLength(7);
    const seventh = state.positions[6];
    expect(seventh.mapping).toBe("");
    expect(FACES).not.toContain(seventh.mapping);
  });

  it("re-uses the remaining defaults before falling back to blank", () => {
    // Start from a trimmed list so the next add draws a default rather than a blank.
    let state = { ...initial(), positions: initial().positions.slice(0, 3) };
    state = reducer(state, { type: ADD_ASSIGNMENT_POSITION });
    expect(FACES).toContain(state.positions[3].mapping);
  });

  it("reset restores the six defaults and detaches them from prior edits", () => {
    let state = initial();
    state.positions[0].helpText = "mutated";
    state = reducer(state, { type: RESET_ASSIGNMENT_FORM });
    expect(state.positions).toHaveLength(6);
    expect(state.positions[0].helpText).not.toBe("mutated");
  });
});

describe("form defaults the payload builder depends on", () => {
  it("publish is an array — published is submitted as publish.length", () => {
    expect(Array.isArray(initial().publish)).toBe(true);
    expect(initial().publish).toHaveLength(0);
  });

  it("selection fields are arrays, not scalars", () => {
    const s = initial();
    expect(Array.isArray(s.assignmentTypeSelection)).toBe(true);
    expect(Array.isArray(s.gradeTypeSelection)).toBe(true);
    expect(Array.isArray(s.selectedRow)).toBe(true);
  });
});
