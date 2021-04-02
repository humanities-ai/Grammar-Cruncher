import { CombinedWordActions } from "../types";
const { UPDATE_COMBINED_WORDS } = CombinedWordActions;

export const updateCombinedWords = (payload) => ({
  type: UPDATE_COMBINED_WORDS,
  payload,
});
