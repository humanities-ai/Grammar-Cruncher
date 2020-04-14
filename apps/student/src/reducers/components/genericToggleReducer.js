import { GenericActions } from "../../actions/types";
const { UPDATE_TOGGLE } = GenericActions;

const initialState = {
  genericToggle: false,
};

export default function (state = initialState, action) {
  switch (action.type) {
    case UPDATE_TOGGLE:
      return {
        ...state,
        genericToggle: !state.genericToggle,
      };
    default:
      return state;
  }
}
