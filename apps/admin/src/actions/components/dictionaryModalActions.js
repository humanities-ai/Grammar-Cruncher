import { DictionaryModalActions } from "../types";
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

export const closeDictionaryModal = () => ({
  type: DICTIONARY_MODAL_CLOSE
});

export const dictionaryModalReset = () => ({
  type: DICTIONARY_MODAL_RESET
});

export const updateSearchValue = payload => ({
  type: DICTIONARY_MODAL_SEARCH_VALUE,
  payload
});

export const updatedSelectedWord = payload => ({
  type: DICTIONARY_MODAL_SELECTED_WORD,
  payload
});

export const toggleDictionaryModal = () => ({
  type: DICTIONARY_MODAL_TOGGLE
});

export const updateMatchedObj = payload => ({
  type: DICTIONARY_MODAL_UPDATE_MATCHED_OBJ,
  payload
});

export const updateSearchMatch = payload => ({
  type: DICTIONARY_MODAL_UPDATE_SEARCH_MATCH,
  payload
});

export const updateToggleFilter = payload => ({
  type: DICTIONARY_MODAL_UPDATE_TOGGLE_FILTER,
  payload
});
