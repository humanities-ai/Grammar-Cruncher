import { MenuBTNActions } from "../../actions/types";
const { TOGGLE_MENU } = MenuBTNActions;

const initialState = {
  toggleMenu: false
};

export default function menuBTNReducer(state = initialState, action) {
  switch (action.type) {
    case TOGGLE_MENU:
      return {
        ...state,
        toggleMenu: action.payload
      };
    default:
      return state;
  }
}
