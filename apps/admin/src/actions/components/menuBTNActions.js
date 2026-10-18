import { MenuBTNActions } from "../types";
const { TOGGLE_MENU } = MenuBTNActions;

export const toggleMenu = payload => ({
  type: TOGGLE_MENU,
  payload
});
