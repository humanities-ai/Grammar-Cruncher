import { CombinedWordActions } from "../../actions/types";
const { UPDATE_COMBINED_WORDS } = CombinedWordActions;

const initialState = {
  combinedWordsList: " ",
};

export default function (state = initialState, action) {
  switch (action.type) {
    case UPDATE_COMBINED_WORDS:
      return {
        ...state,
        combinedWordsList: [...state.combinedWordsList, action.payload],
      };
    default:
      return state;
  }
}
