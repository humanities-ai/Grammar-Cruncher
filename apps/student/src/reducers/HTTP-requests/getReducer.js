import { GetActions } from "../../actions/types";
const {
  GET_ALL_ASSIGNMENTS,
  GET_ALL_WORDS,
  GET_COURSES,
  GET_SPECIFIC_ASSIGNMENT,
  GET_SPECIFIC_WORD
} = GetActions;

const initialState = {
  allAssignments: [],
  allCourses: [],
  allWords: [],
  assignment: [],
  specificWord: {}
};

export default function(state = initialState, action) {
  switch (action.type) {
    case GET_ALL_ASSIGNMENTS:
      return {
        ...state,
        allAssignments: action.payload
      };
    case GET_ALL_WORDS:
      return {
        ...state,
        allWords: action.payload
      };
    case GET_COURSES:
      return {
        ...state,
        allCourses: action.payload
      };
    case GET_SPECIFIC_ASSIGNMENT:
      return {
        ...state,
        assignment: action.payload
      };
    case GET_SPECIFIC_WORD:
      return {
        ...state,
        specificWord: action.payload
      };
    default:
      return state;
  }
}
