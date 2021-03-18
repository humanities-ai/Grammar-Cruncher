import { SearchFilterActions } from "../../actions/types";
import uuid from "uuid";
const {
  ALPHABETICAL_ADD_FILTER,
  ALPHABETICAL_REMOVE_FILTER,
  ASSIGNMENT_ADD_FILTER,
  ASSIGNMENT_REMOVE_FILTER,
  CLEAR_COURSE_SEARCH,
  CLEAR_FILTERED_LIST,
  CLEAR_MODULE_SEARCH,
  CLEAR_SECTION_SEARCH,
  COURSE_ADD_APPLIED_FILTER,
  COURSE_REMOVE_APPLIED_FILTER,
  END_DATE_ADD_APPLIED_FILTER,
  END_DATE_REMOVE_APPLIED_FILTER,
  GRADE_ADD_FILTER,
  GRADE_REMOVE_FILTER,
  MODULE_ADD_APPLIED_FILTER,
  MODULE_REMOVE_APPLIED_FILTER,
  POSFILTER_ADD_FILTER,
  POSFILTER_REMOVE_FILTER,
  PUBLISHED_ADD_FILTER,
  PUBLISHED_REMOVE_FILTER,
  REMOVE_COURSE_SEARCH_OBJ,
  REMOVE_MODULE_SEARCH_OBJ,
  REMOVE_SECTION_SEARCH_OBJ,
  RESET_SEARCH_FILTER,
  SECTION_ADD_APPLIED_FILTER,
  SECTION_REMOVE_APPLIED_FILTER,
  START_DATE_ADD_APPLIED_FILTER,
  START_DATE_REMOVE_APPLIED_FILTER,
  UPDATE_COURSE_SEARCH_OBJ,
  UPDATE_COURSE_SEARCH_VALUE,
  UPDATE_FILTERED_LIST,
  UPDATE_MODULE_SEARCH_OBJ,
  UPDATE_MODULE_SEARCH_VALUE,
  UPDATE_SECTION_SEARCH_OBJ,
  UPDATE_SECTION_SEARCH_VALUE,
  UPDATE_END_DATE,
  UPDATE_START_DATE,
} = SearchFilterActions;

const initialState = {
  AlphabeticalFilter: {
    appliedFilters: [],
    bodyID: uuid(),
    headingID: uuid(),
    name: "Alphabetical",
    values: [
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
      "g",
      "h",
      "i",
      "j",
      "k",
      "l",
      "m",
      "n",
      "o",
      "p",
      "q",
      "r",
      "s",
      "t",
      "u",
      "v",
      "w",
      "x",
      "y",
      "z",
    ],
  },
  AssignmentFilter: {
    appliedFilters: [],
    bodyID: uuid(),
    headingID: uuid(),
    name: "Assignment Type",
    values: ["passage", "vocab list"],
  },
  ClassFilter: {
    appliedFilters: [],
    bodyID: uuid(),
    courseSearchObj: {},
    courseSearchValue: "",
    headingID: uuid(),
    moduleSearchObj: {},
    moduleSearchValue: "",
    name: "Class",
    sectionSearchObj: {},
    sectionSearchValue: "",
  },
  DateFilter: {
    appliedFilters: [],
    bodyID: uuid(),
    endDate: null,
    headingID: uuid(),
    name: "Date",
    startDate: null,
  },
  filteredList: [],
  GradeFilter: {
    appliedFilters: [],
    bodyID: uuid(),
    headingID: uuid(),
    name: "Grade Type",
    values: ["practice", "assessment"],
  },
  POSFilter: {
    appliedFilters: [],
    bodyID: uuid(),
    headingID: uuid(),
    name: "Part of Speech",
    values: ["article", "modifier", "preposition", "noun", "pronoun", "verb"],
  },
  PublishedFilter: {
    appliedFilters: [],
    bodyID: uuid(),
    headingID: uuid(),
    name: "Published",
    values: ["Not Published", "Published"],
  },
};

export default function (state = initialState, action) {
  switch (action.type) {
    case ALPHABETICAL_ADD_FILTER:
      return {
        ...state,
        AlphabeticalFilter: {
          ...state.AlphabeticalFilter,
          appliedFilters: [action.payload],
        },
      };
    case ALPHABETICAL_REMOVE_FILTER:
      return {
        ...state,
        AlphabeticalFilter: {
          ...state.AlphabeticalFilter,
          appliedFilters: [],
        },
      };
    case ASSIGNMENT_ADD_FILTER:
      return {
        ...state,
        AssignmentFilter: {
          ...state.AssignmentFilter,
          appliedFilters: [action.payload],
        },
      };
    case ASSIGNMENT_REMOVE_FILTER:
      return {
        ...state,
        AssignmentFilter: {
          ...state.AssignmentFilter,
          appliedFilters: [],
        },
      };
    case CLEAR_COURSE_SEARCH:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: [],
          courseSearchObj: {},
          courseSearchValue: "",
          moduleSearchObj: {},
          moduleSearchValue: "",
          sectionSearchObj: {},
          sectionSearchValue: "",
        },
      };
    case CLEAR_FILTERED_LIST:
      return {
        ...state,
        filteredList: [],
      };
    case CLEAR_MODULE_SEARCH:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: state.ClassFilter.appliedFilters.filter(
            (item) => !item.startsWith("Module")
          ),
          moduleSearchObj: {},
          moduleSearchValue: "",
        },
      };
    case CLEAR_SECTION_SEARCH:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: state.ClassFilter.appliedFilters.filter(
            (item) => !item.startsWith("Section")
          ),
          sectionSearchObj: {},
          sectionSearchValue: "",
        },
      };
    case COURSE_ADD_APPLIED_FILTER:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: state.ClassFilter.appliedFilters
            .filter((item) => !item.startsWith("Course"))
            .concat(action.payload),
        },
      };
    case COURSE_REMOVE_APPLIED_FILTER:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: state.ClassFilter.appliedFilters.filter(
            (item) => !item.startsWith("Course")
          ),
        },
      };
    case END_DATE_ADD_APPLIED_FILTER:
      return {
        ...state,
        DateFilter: {
          ...state.DateFilter,
          appliedFilters: state.DateFilter.appliedFilters
            .filter((item) => !item.startsWith("End Date"))
            .concat(action.payload),
        },
      };
    case END_DATE_REMOVE_APPLIED_FILTER:
      return {
        ...state,
        DateFilter: {
          ...state.DateFilter,
          appliedFilters: state.DateFilter.appliedFilters.filter(
            (item) => !item.startsWith("End Date")
          ),
        },
      };
    case GRADE_ADD_FILTER:
      return {
        ...state,
        GradeFilter: {
          ...state.GradeFilter,
          appliedFilters: [action.payload],
        },
      };
    case GRADE_REMOVE_FILTER:
      return {
        ...state,
        GradeFilter: {
          ...state.GradeFilter,
          appliedFilters: [],
        },
      };
    case MODULE_ADD_APPLIED_FILTER:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: state.ClassFilter.appliedFilters
            .filter((item) => !item.startsWith("Module"))
            .concat(action.payload),
        },
      };
    case MODULE_REMOVE_APPLIED_FILTER:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: state.ClassFilter.appliedFilters.filter(
            (item) => !item.startsWith("Module")
          ),
        },
      };
    case POSFILTER_ADD_FILTER:
      return {
        ...state,
        POSFilter: {
          ...state.POSFilter,
          appliedFilters: [...state.POSFilter.appliedFilters, action.payload],
        },
      };
    case POSFILTER_REMOVE_FILTER:
      return {
        ...state,
        POSFilter: {
          ...state.POSFilter,
          appliedFilters: state.POSFilter.appliedFilters.filter(
            (item) => item !== action.payload
          ),
        },
      };
    case PUBLISHED_ADD_FILTER:
      return {
        ...state,
        PublishedFilter: {
          ...state.PublishedFilter,
          appliedFilters: [action.payload],
        },
      };
    case PUBLISHED_REMOVE_FILTER:
      return {
        ...state,
        PublishedFilter: {
          ...state.PublishedFilter,
          appliedFilters: [],
        },
      };
    case REMOVE_COURSE_SEARCH_OBJ:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          courseSearchObj: {},
        },
      };
    case REMOVE_MODULE_SEARCH_OBJ:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          moduleSearchObj: {},
        },
      };
    case REMOVE_SECTION_SEARCH_OBJ:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          sectionSearchObj: {},
        },
      };
    case RESET_SEARCH_FILTER:
      return {
        ...state,
        AlphabeticalFilter: {
          ...state.AlphabeticalFilter,
          appliedFilters: [],
        },
        AssignmentFilter: {
          ...state.AssignmentFilter,
          appliedFilters: [],
        },
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: [],
          courseSearchObj: {},
          courseSearchValue: "",
          moduleSearchObj: {},
          moduleSearchValue: "",
          sectionSearchObj: {},
          sectionSearchValue: "",
        },
        DateFilter: {
          ...state.DateFilter,
          appliedFilters: [],
          endDate: null,
          startDate: null,
        },
        GradeFilter: {
          ...state.GradeFilter,
          appliedFilters: [],
        },
        POSFilter: {
          ...state.POSFilter,
          appliedFilters: [],
        },
        PublishedFilter: {
          ...state.PublishedFilter,
          appliedFilters: [],
        },
      };
    case SECTION_ADD_APPLIED_FILTER:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: state.ClassFilter.appliedFilters
            .filter((item) => !item.startsWith("Section"))
            .concat(action.payload),
        },
      };
    case SECTION_REMOVE_APPLIED_FILTER:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          appliedFilters: state.ClassFilter.appliedFilters.filter(
            (item) => !item.startsWith("Section")
          ),
        },
      };
    case START_DATE_ADD_APPLIED_FILTER:
      return {
        ...state,
        DateFilter: {
          ...state.DateFilter,
          appliedFilters: state.DateFilter.appliedFilters
            .filter((item) => !item.startsWith("Start Date"))
            .concat(action.payload),
        },
      };
    case START_DATE_REMOVE_APPLIED_FILTER:
      return {
        ...state,
        DateFilter: {
          ...state.DateFilter,
          appliedFilters: state.DateFilter.appliedFilters.filter(
            (item) => !item.startsWith("Start Date")
          ),
        },
      };
    case UPDATE_COURSE_SEARCH_OBJ:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          courseSearchObj: action.payload,
        },
      };
    case UPDATE_COURSE_SEARCH_VALUE:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          courseSearchValue: action.payload,
        },
      };
    case UPDATE_FILTERED_LIST:
      return {
        ...state,
        filteredList: action.payload,
      };
    case UPDATE_MODULE_SEARCH_OBJ:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          moduleSearchObj: action.payload,
        },
      };
    case UPDATE_MODULE_SEARCH_VALUE:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          moduleSearchValue: action.payload,
        },
      };
    case UPDATE_SECTION_SEARCH_OBJ:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          sectionSearchObj: action.payload,
        },
      };
    case UPDATE_SECTION_SEARCH_VALUE:
      return {
        ...state,
        ClassFilter: {
          ...state.ClassFilter,
          sectionSearchValue: action.payload,
        },
      };
    case UPDATE_END_DATE:
      return {
        ...state,
        DateFilter: {
          ...state.DateFilter,
          endDate: action.payload,
        },
      };
    case UPDATE_START_DATE:
      return {
        ...state,
        DateFilter: {
          ...state.DateFilter,
          startDate: action.payload,
        },
      };
    default:
      return state;
  }
}
