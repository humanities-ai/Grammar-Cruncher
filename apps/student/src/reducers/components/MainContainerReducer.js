import { HeaderActions } from "../../actions/types";
const { UPDATE_TITLE } = HeaderActions;

const initialState = {
  pageTitle: ""
};

export default function(state = initialState, action) {
  switch (action.type) {
    case UPDATE_TITLE:
      return {
        ...state,
        pageTitle: action.payload
      };
    default:
      return state;
  }
}
