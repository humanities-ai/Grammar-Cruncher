import { GetActions } from "../../actions/types";
const {
  GET_ALL_ASSIGNMENTS,
  GET_SECTION_ASSIGNMENTS,
  GET_ALL_WORDS,
  GET_COURSES,
  GET_SPECIFIC_ASSIGNMENT,
  GET_SPECIFIC_WORD,
  GET_WORD_INFO,
  GET_PARADIGM,
  GET_TRANSLATION,
  GET_EXAMPLES,
  SESSION_EXPIRED
} = GetActions;

const initialState = {
  allAssignments: [],
  allSectionAssignments: [],
  allCourses: [],
  allWords: [],
  assignment: [],
  sessionExpired: false,
  specificWord: {},
  wordInfo: null,
  paradigm: null,
  translation: null,
  sentenceExamples: null,
};

export default function getReducer (state = initialState, action) {
  switch (action.type) {
    case GET_ALL_ASSIGNMENTS:
      return {
        ...state,
        allAssignments: action.payload,
        sessionExpired: false
      };
    case GET_SECTION_ASSIGNMENTS:
      return {
        ...state,
        sectionAssignments: action.payload,
        sessionExpired: false
      };
    case GET_ALL_WORDS:
      return {
        ...state,
        allWords: action.payload,
        sessionExpired: false
      };
    case GET_COURSES:
      return {
        ...state,
        allCourses: action.payload,
        sessionExpired: false
      };
    case GET_SPECIFIC_ASSIGNMENT:
      return {
        ...state,
        assignment: action.payload,
        sessionExpired: false
      };
    case GET_SPECIFIC_WORD:
      return {
        ...state,
        sessionExpired: false,
        specificWord: action.payload
      };
    case GET_WORD_INFO:
      return {
        ...state,
        wordInfo: action.payload,
      };
    case GET_PARADIGM:
      return {
        ...state,
        paradigm: action.payload,
      };
    case GET_TRANSLATION:
      return {
        ...state,
        translation: action.payload,
      };
    case GET_EXAMPLES:
      return {
        ...state,
        sentenceExamples: action.payload,
      };
    case SESSION_EXPIRED:
      return {
        ...state,
        sessionExpired: true
      }
    default:
      return state;
  }
}
