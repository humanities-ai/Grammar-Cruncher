import { DictionaryModalActions } from "../../actions/types";
const {
  DICTIONARY_MODAL_CLOSE,
  DICTIONARY_MODAL_RESET,
  DICTIONARY_MODAL_SEARCH_VALUE,
  DICTIONARY_MODAL_SELECTED_WORD,
  DICTIONARY_MODAL_TOGGLE,
  DICTIONARY_MODAL_UPDATE_MATCHED_OBJ,
  DICTIONARY_MODAL_UPDATE_SEARCH_MATCH,
  DICTIONARY_MODAL_UPDATE_TOGGLE_FILTER
} = DictionaryModalActions;

const initialState = {
  selectedWord: "",
  matchedObj: {},
  searchValue: "",
  searchMatch: false,
  toggle: false,
  toggleFilter: false
};

export default function(state = initialState, action) {
  switch (action.type) {
    case DICTIONARY_MODAL_CLOSE:
      return {
        ...state,
        toggle: false,
        selectedWord: ""
      };
    case DICTIONARY_MODAL_RESET:
      return {
        ...state,
        selectedWord: "",
        matchedObj: {},
        searchValue: "",
        searchMatch: false,
        toggleFilter: false
      };
    case DICTIONARY_MODAL_SEARCH_VALUE:
      return {
        ...state,
        searchValue: action.payload
      };
    case DICTIONARY_MODAL_SELECTED_WORD:
      return {
        ...state,
        selectedWord: action.payload,
        searchMatch: false
      };
    case DICTIONARY_MODAL_TOGGLE:
      return {
        ...state,
        toggle: !state.toggle
      };
    case DICTIONARY_MODAL_UPDATE_MATCHED_OBJ:
      return {
        ...state,
        matchedObj: action.payload
      };
    case DICTIONARY_MODAL_UPDATE_SEARCH_MATCH:
      return {
        ...state,
        searchMatch: action.payload
      };

    case DICTIONARY_MODAL_UPDATE_TOGGLE_FILTER:
      return {
        ...state,
        toggleFilter: action.payload
      };
    default:
      return state;
  }
}
