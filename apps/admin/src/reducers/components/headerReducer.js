import { HeaderActions } from "../../actions/types";
const { UPDATE_TITLE, PAGE_BTN } = HeaderActions;

const initialState = {
  pageTitle: "",
  primaryBtn: {
    path: undefined,
    text: undefined
  }
};

export default function(state = initialState, action) {
  switch (action.type) {
    case UPDATE_TITLE:
      return {
        ...state,
        pageTitle: action.payload
      };
    case PAGE_BTN:
      return {
        ...state,
        primaryBtn: {
          ...state.primaryBtn,
          path: action.payload.path,
          text: action.payload.text
        }
      };
    default:
      return state;
  }
}
