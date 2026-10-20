import reducer from "./assignmentsReducer";
import { AssignmentsFormActions } from "../../actions/types";

const { RESET_ASSIGNMENT_FORM } = AssignmentsFormActions;
const initial = () => reducer(undefined, { type: "@@INIT" });

// ---------------------------------------------------------------------------
// Vocab Recycle (docs/specs/vocab-recycle, task T5a): R1, R2, R5. The wizard's
// recycle keys follow the options/selection idiom: `recycle` is a checkbox
// (a boolean by its length), `recycleOrders` / `recycleOrderSelection` are an
// option list and its always-an-array selection, and `recycleCounts` holds the
// raw input strings ("" means show the whole basket).
// ---------------------------------------------------------------------------
const {
  UPDATE_ASSIGNMENT_FORM,
  UPDATE_ASSIGNMENT_RECYCLE,
  UPDATE_ASSIGNMENT_RECYCLE_ORDER,
  UPDATE_ASSIGNMENT_RECYCLE_COUNT,
} = AssignmentsFormActions;

const RECYCLE_DEFAULTS = {
  recycle: [],
  recycleOrders: ["list", "shuffle"],
  recycleOrderSelection: ["list"],
  recycleCounts: { noun: "8", verb: "8", modifier: "8" },
};
const recycleSlice = s => ({
  recycle: s.recycle,
  recycleOrders: s.recycleOrders,
  recycleOrderSelection: s.recycleOrderSelection,
  recycleCounts: s.recycleCounts,
});

// What EditAssignment passes to updateAssignmentForm today (synthetic values).
const editPayload = extra => ({
  assignmentTypeSelection: ["vocab list"],
  courseObj: { id: "9", name: "Synthetic Course" },
  courseValue: "Synthetic Course",
  directions: "Synthetic directions.",
  endDate: null,
  gradeTypeSelection: ["practice"],
  id: "900",
  moduleObj: { id: "m9", name: "Synthetic Module" },
  moduleValue: "Synthetic Module",
  passage: "",
  positions: [{ label: "", selectedOption: "none", helpText: "Wer? (Who?)", mapping: "WHO" }],
  sectionObj: { id: "9", name: "Synthetic Section" },
  sectionValue: "Synthetic Section",
  selectedRow: ["vl9"],
  startDate: null,
  name: "Synthetic Assignment",
  publish: ["on"],
  ...extra,
});
const SAVED_ON = {
  recycle: ["on"],
  recycleOrderSelection: ["shuffle"],
  recycleCounts: { noun: "4", verb: "", modifier: "6" },
};

describe("recycle settings (vocab-recycle)", () => {
  it("the three new action types are declared in types.js", () => {
    expect(UPDATE_ASSIGNMENT_RECYCLE).toBe("UPDATE_ASSIGNMENT_RECYCLE");
    expect(UPDATE_ASSIGNMENT_RECYCLE_ORDER).toBe("UPDATE_ASSIGNMENT_RECYCLE_ORDER");
    expect(UPDATE_ASSIGNMENT_RECYCLE_COUNT).toBe("UPDATE_ASSIGNMENT_RECYCLE_COUNT");
  });

  it("defaults: unchecked, list order preselected, three 8s (R1, R2)", () => {
    expect(recycleSlice(initial())).toEqual(RECYCLE_DEFAULTS);
    expect(Array.isArray(initial().recycle)).toBe(true);
    expect(Array.isArray(initial().recycleOrderSelection)).toBe(true);
  });

  it("UPDATE_ASSIGNMENT_RECYCLE toggles between [] and [\"on\"]", () => {
    let state = initial();
    state = reducer(state, { type: UPDATE_ASSIGNMENT_RECYCLE, payload: "on" });
    expect(state.recycle).toEqual(["on"]);
    state = reducer(state, { type: UPDATE_ASSIGNMENT_RECYCLE, payload: "on" });
    expect(state.recycle).toEqual([]);
    state = reducer(state, { type: UPDATE_ASSIGNMENT_RECYCLE, payload: "on" });
    expect(state.recycle).toEqual(["on"]);
  });

  it("UPDATE_ASSIGNMENT_RECYCLE_ORDER sets [value]", () => {
    let state = initial();
    state = reducer(state, { type: UPDATE_ASSIGNMENT_RECYCLE_ORDER, payload: "shuffle" });
    expect(state.recycleOrderSelection).toEqual(["shuffle"]);
    state = reducer(state, { type: UPDATE_ASSIGNMENT_RECYCLE_ORDER, payload: "list" });
    expect(state.recycleOrderSelection).toEqual(["list"]);
    expect(state.recycleOrders).toEqual(["list", "shuffle"]);
  });

  it("UPDATE_ASSIGNMENT_RECYCLE_COUNT replaces only that basket, in a new object", () => {
    const before = initial();
    const beforeCounts = { ...before.recycleCounts };
    const after = reducer(before, {
      type: UPDATE_ASSIGNMENT_RECYCLE_COUNT,
      payload: { basket: "verb", value: "" },
    });
    expect(after.recycleCounts).toEqual({ noun: "8", verb: "", modifier: "8" });
    expect(after.recycleCounts).not.toBe(before.recycleCounts);
    expect(before.recycleCounts).toEqual(beforeCounts);

    const next = reducer(after, {
      type: UPDATE_ASSIGNMENT_RECYCLE_COUNT,
      payload: { basket: "modifier", value: "12" },
    });
    expect(next.recycleCounts).toEqual({ noun: "8", verb: "", modifier: "12" });
    expect(after.recycleCounts).toEqual({ noun: "8", verb: "", modifier: "8" });
  });

  it("RESET_ASSIGNMENT_FORM restores the defaults with fresh objects", () => {
    const state = reducer(initial(), { type: RESET_ASSIGNMENT_FORM });
    expect(recycleSlice(state)).toEqual(RECYCLE_DEFAULTS);

    // Mutate the reset state in place; the next reset must not see it.
    state.recycle.push("on");
    state.recycleOrderSelection[0] = "shuffle";
    state.recycleCounts.noun = "mutated";
    const reset = reducer(state, { type: RESET_ASSIGNMENT_FORM });
    expect(recycleSlice(reset)).toEqual(RECYCLE_DEFAULTS);
    expect(reset.recycle).not.toBe(state.recycle);
    expect(reset.recycleOrderSelection).not.toBe(state.recycleOrderSelection);
    expect(reset.recycleCounts).not.toBe(state.recycleCounts);
    expect(recycleSlice(initial())).toEqual(RECYCLE_DEFAULTS);
  });

  it("RESET_ASSIGNMENT_FORM clears settings changed through the actions", () => {
    let state = initial();
    state = reducer(state, { type: UPDATE_ASSIGNMENT_RECYCLE, payload: "on" });
    state = reducer(state, { type: UPDATE_ASSIGNMENT_RECYCLE_ORDER, payload: "shuffle" });
    state = reducer(state, {
      type: UPDATE_ASSIGNMENT_RECYCLE_COUNT,
      payload: { basket: "noun", value: "3" },
    });
    state = reducer(state, { type: RESET_ASSIGNMENT_FORM });
    expect(recycleSlice(state)).toEqual(RECYCLE_DEFAULTS);
  });

  it("UPDATE_ASSIGNMENT_FORM takes the payload's recycle keys (R5)", () => {
    const state = reducer(initial(), { type: UPDATE_ASSIGNMENT_FORM, payload: editPayload(SAVED_ON) });
    expect(state.recycle).toEqual(["on"]);
    expect(state.recycleOrderSelection).toEqual(["shuffle"]);
    expect(state.recycleCounts).toEqual({ noun: "4", verb: "", modifier: "6" });
    expect(state.recycleOrders).toEqual(["list", "shuffle"]);
    // The existing keys still load as before.
    expect(state.id).toBe("900");
    expect(state.selectedRow).toEqual(["vl9"]);
  });

  it("UPDATE_ASSIGNMENT_FORM falls back to the defaults when the recycle keys are absent", () => {
    let state = initial();
    state = reducer(state, { type: UPDATE_ASSIGNMENT_RECYCLE, payload: "on" });
    state = reducer(state, { type: UPDATE_ASSIGNMENT_RECYCLE_ORDER, payload: "shuffle" });
    state = reducer(state, {
      type: UPDATE_ASSIGNMENT_RECYCLE_COUNT,
      payload: { basket: "verb", value: "2" },
    });
    state = reducer(state, { type: UPDATE_ASSIGNMENT_FORM, payload: editPayload({}) });
    expect(recycleSlice(state)).toEqual(RECYCLE_DEFAULTS);
  });

  it("editing one assignment and then resetting does not carry its settings into the next", () => {
    let state = reducer(initial(), { type: UPDATE_ASSIGNMENT_FORM, payload: editPayload(SAVED_ON) });
    expect(state.recycle).toEqual(["on"]);
    state = reducer(state, { type: RESET_ASSIGNMENT_FORM });
    expect(recycleSlice(state)).toEqual(RECYCLE_DEFAULTS);

    // The next edit, of an assignment saved without recycle settings.
    state = reducer(state, {
      type: UPDATE_ASSIGNMENT_FORM,
      payload: editPayload({ id: "901", name: "Another Synthetic Assignment" }),
    });
    expect(recycleSlice(state)).toEqual(RECYCLE_DEFAULTS);
  });

  it("a count edit after loading an assignment does not write through to the loaded payload", () => {
    const payload = editPayload({
      recycle: ["on"],
      recycleOrderSelection: ["list"],
      recycleCounts: { noun: "5", verb: "5", modifier: "5" },
    });
    let state = reducer(initial(), { type: UPDATE_ASSIGNMENT_FORM, payload });
    expect(state.recycleCounts).toEqual({ noun: "5", verb: "5", modifier: "5" });
    state = reducer(state, {
      type: UPDATE_ASSIGNMENT_RECYCLE_COUNT,
      payload: { basket: "noun", value: "9" },
    });
    expect(state.recycleCounts.noun).toBe("9");
    expect(payload.recycleCounts.noun).toBe("5");
  });
});
