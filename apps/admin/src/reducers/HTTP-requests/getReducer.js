import { GetActions } from "../../actions/types";
const {
  GET_ALL_ASSIGNMENTS,
  GET_ALL_WORDS,
  GET_ALL_VOCAB_LISTS,
  GET_COURSES,
  GET_SPECIFIC_ASSIGNMENT,
  GET_SPECIFIC_WORD,
  GET_STATS
} = GetActions;

const initialState = {
  allAssignments: [],
  allWords: [],
  allVocab: [],
  allCourses: [],
  specificAssignment: {},
  specificWord: {},
  stats: {}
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
    case GET_ALL_VOCAB_LISTS:
      return {
        ...state,
        allVocab: action.payload
      };
    case GET_SPECIFIC_WORD:
      return {
        ...state,
        specificWord: action.payload
      };
    case GET_SPECIFIC_ASSIGNMENT:
      return {
        ...state,
        specificAssignment: action.payload
      };
    case GET_COURSES:
      return {
        ...state,
        allCourses: action.payload
      };
    case GET_STATS:
      return {
        ...state,
        stats: action.payload
      };
    default:
      return state;
  }
}
