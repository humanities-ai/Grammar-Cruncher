import { AssignmentsFormActions } from "../../actions/types";
const {
  ADD_ASSIGNMENT_POSITION,
  ASSIGNMENT_FORM_REDIRECT,
  RESET_ASSIGNMENT_FORM,
  UPDATE_ASSIGNMENT_COURSE_OBJ,
  UPDATE_ASSIGNMENT_COURSE_VALUE,
  UPDATE_ASSIGNMENT_DIRECTIONS,
  UPDATE_ASSIGNMENT_END_DATE,
  UPDATE_ASSIGNMENT_FORM,
  UPDATE_ASSIGNMENT_GRADE_TYPE,
  UPDATE_ASSIGNMENT_MODULE_OBJ,
  UPDATE_ASSIGNMENT_MODULE_VALUE,
  UPDATE_ASSIGNMENT_PASSAGE,
  UPDATE_ASSIGNMENT_POSITION_HELP_TEXT,
  UPDATE_ASSIGNMENT_POSITION_LABELS,
  UPDATE_ASSIGNMENT_POSITIONS,
  UPDATE_ASSIGNMENT_POSITION_SELECTED_OPTION,
  UPDATE_ASSIGNMENT_POSITION_MAPPING,
  UPDATE_ASSIGNMENT_SECTION_OBJ,
  UPDATE_ASSIGNMENT_SECTION_VALUE,
  UPDATE_ASSIGNMENT_SELECTED_VOCAB_LIST,
  UPDATE_ASSIGNMENT_START_DATE,
  UPDATE_ASSIGNMENT_SUBMITTED,
  UPDATE_ASSIGNMENT_TYPE,
  UPDATE_ASSIGNMENT_NAME,
  UPDATE_ASSIGNMENT_PUBLISH,
  UPDATE_ASSIGNMENT_RECYCLE,
  UPDATE_ASSIGNMENT_RECYCLE_ORDER,
  UPDATE_ASSIGNMENT_RECYCLE_COUNT,
} = AssignmentsFormActions;

const DEFAULT_POSITIONS = [
  { label: "", selectedOption: "none", helpText: "Wer? (Who?)", mapping: "WHO" },
  { label: "", selectedOption: "none", helpText: "Was? (What?)", mapping: "WHAT" },
  { label: "", selectedOption: "none", helpText: "Wann? (When?)", mapping: "WHEN" },
  { label: "", selectedOption: "none", helpText: "Wo? (Where?)", mapping: "WHERE" },
  { label: "", selectedOption: "none", helpText: "Wie? (How?)", mapping: "HOW" },
  { label: "", selectedOption: "none", helpText: "Warum? (Why?)", mapping: "WHY" },
];

const initialState = {
  assignmentTypes: ["passage", "vocab list", "free form"],
  assignmentTypeSelection: [],
  courseObj: "",
  courseValue: "",
  directions: "",
  endDate: null,
  gradeTypes: ["practice", "assessment"],
  gradeTypeSelection: [],
  id: "",
  moduleObj: "",
  moduleValue: "",
  passage: "",
  positions: DEFAULT_POSITIONS.map(p => ({ ...p })),
  redirect: false,
  sectionObj: "",
  sectionValue: "",
  selectedRow: [],
  startDate: null,
  submitted: false,
  name: "",
  publish: [],
  recycle: [],
  recycleOrders: ["list", "shuffle"],
  recycleOrderSelection: ["list"],
  recycleCounts: { noun: "8", verb: "8", modifier: "8" },
};

export default function (state = initialState, action) {
  switch (action.type) {
    case ADD_ASSIGNMENT_POSITION: {
      const nextIdx = state.positions.length;
      const next = nextIdx < DEFAULT_POSITIONS.length
        ? { ...DEFAULT_POSITIONS[nextIdx] }
        : { label: "", selectedOption: "none", helpText: "", mapping: "" };
      return {
        ...state,
        positions: [...state.positions, next],
      };
    }
    case ASSIGNMENT_FORM_REDIRECT:
      return {
        ...state,
        redirect: action.payload,
      };
    case RESET_ASSIGNMENT_FORM:
      return {
        ...state,
        assignmentTypeSelection: [],
        courseObj: "",
        courseValue: "",
        directions: "",
        endDate: null,
        gradeTypeSelection: [],
        id: "",
        moduleObj: "",
        moduleValue: "",
        passage: "",
        positions: DEFAULT_POSITIONS.map(p => ({ ...p })),
        redirect: false,
        sectionObj: "",
        sectionValue: "",
        selectedRow: [],
        startDate: null,
        submitted: false,
        name: "",
        publish: [],
        recycle: [],
        recycleOrderSelection: ["list"],
        recycleCounts: { noun: "8", verb: "8", modifier: "8" },
      };
    case UPDATE_ASSIGNMENT_COURSE_OBJ:
      return {
        ...state,
        courseObj: action.payload,
      };
    case UPDATE_ASSIGNMENT_COURSE_VALUE:
      return {
        ...state,
        courseValue: action.payload,
      };
    case UPDATE_ASSIGNMENT_DIRECTIONS:
      return {
        ...state,
        directions: action.payload,
      };
    case UPDATE_ASSIGNMENT_END_DATE:
      return {
        ...state,
        endDate: action.payload,
      };
    case UPDATE_ASSIGNMENT_FORM:
      return {
        ...state,
        assignmentTypeSelection: action.payload.assignmentTypeSelection,
        courseObj: action.payload.courseObj,
        courseValue: action.payload.courseValue,
        directions: action.payload.directions,
        endDate: action.payload.endDate,
        gradeTypeSelection: action.payload.gradeTypeSelection,
        id: action.payload.id,
        moduleObj: action.payload.moduleObj,
        moduleValue: action.payload.moduleValue,
        passage: action.payload.passage,
        positions: action.payload.positions,
        sectionObj: action.payload.sectionObj,
        sectionValue: action.payload.sectionValue,
        selectedRow: action.payload.selectedRow,
        startDate: action.payload.startDate,
        redirect: false,
        name: action.payload.name,
        publish: action.payload.publish,
        recycle: action.payload.recycle || [],
        recycleOrderSelection: action.payload.recycleOrderSelection || ["list"],
        recycleCounts: action.payload.recycleCounts
          ? { ...action.payload.recycleCounts }
          : { noun: "8", verb: "8", modifier: "8" },
      };
    case UPDATE_ASSIGNMENT_GRADE_TYPE:
      return {
        ...state,
        gradeTypeSelection: [action.payload],
      };
    case UPDATE_ASSIGNMENT_MODULE_OBJ:
      return {
        ...state,
        moduleObj: action.payload,
      };
    case UPDATE_ASSIGNMENT_MODULE_VALUE:
      return {
        ...state,
        moduleValue: action.payload,
      };
    case UPDATE_ASSIGNMENT_PASSAGE:
      return {
        ...state,
        passage: action.payload,
      };
    case UPDATE_ASSIGNMENT_POSITION_HELP_TEXT:
      return {
        ...state,
        positions: state.positions.map((item, index) => {
          if (index === action.index) {
            item.helpText = action.value;
          }
          return item;
        }),
      };
    case UPDATE_ASSIGNMENT_POSITION_LABELS:
      let counter = 1;
      return {
        ...state,
        positions: state.positions.map((item) => {
          item.label = String(counter);
          counter++;

          return item;
        }),
      };
    case UPDATE_ASSIGNMENT_POSITIONS:
      return {
        ...state,
        positions: action.payload,
      };
    case UPDATE_ASSIGNMENT_POSITION_SELECTED_OPTION:
      return {
        ...state,
        positions: state.positions.map((item, index) => {
          if (index === action.index) {
            item.selectedOption = action.value;
          }
          return item;
        }),
      };
    case UPDATE_ASSIGNMENT_POSITION_MAPPING:
      return {
        ...state,
        positions: state.positions.map((item, index) => {
          if (index === action.index) {
            item.mapping = action.value;
          }
          return item;
        }),
      };
    case UPDATE_ASSIGNMENT_SECTION_OBJ:
      return {
        ...state,
        sectionObj: action.payload,
      };
    case UPDATE_ASSIGNMENT_SECTION_VALUE:
      return {
        ...state,
        sectionValue: action.payload,
      };
    case UPDATE_ASSIGNMENT_SELECTED_VOCAB_LIST:
      return {
        ...state,
        selectedRow: [action.payload],
      };
    case UPDATE_ASSIGNMENT_START_DATE:
      return {
        ...state,
        startDate: action.payload,
      };
    case UPDATE_ASSIGNMENT_SUBMITTED:
      return {
        ...state,
        submitted: action.payload,
      };
    case UPDATE_ASSIGNMENT_TYPE:
      return {
        ...state,
        assignmentTypeSelection: [action.payload],
      };
    case UPDATE_ASSIGNMENT_NAME:
      return {
        ...state,
        name: action.payload,
      };
    case UPDATE_ASSIGNMENT_PUBLISH:
      return {
        ...state,
        publish: state.publish.length ? [] : [action.payload],
      };
    case UPDATE_ASSIGNMENT_RECYCLE:
      return {
        ...state,
        recycle: state.recycle.length ? [] : [action.payload],
      };
    case UPDATE_ASSIGNMENT_RECYCLE_ORDER:
      return {
        ...state,
        recycleOrderSelection: [action.payload],
      };
    case UPDATE_ASSIGNMENT_RECYCLE_COUNT:
      return {
        ...state,
        recycleCounts: {
          ...state.recycleCounts,
          [action.payload.basket]: action.payload.value,
        },
      };
    default:
      return state;
  }
}
