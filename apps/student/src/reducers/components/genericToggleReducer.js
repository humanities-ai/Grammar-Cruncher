import { GenericActions } from "../../actions/types";
const { UPDATE_TOGGLE, UPDATE_PHRASE_BUILDER_TOGGLE } = GenericActions;

const initialState = {
  genericToggle: false,
  phraseBuilderToggle: false,
};

export default function (state = initialState, action) {
  switch (action.type) {
    case UPDATE_TOGGLE:
      return {
        ...state,
        genericToggle: !state.genericToggle,
      };
    case UPDATE_PHRASE_BUILDER_TOGGLE:
      return {
        ...state,
        phraseBuilderToggle: !state.phraseBuilderToggle,
      };
    default:
      return state;
  }
}
