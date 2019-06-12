import { HeaderActions } from "../types";
const { UPDATE_TITLE, PAGE_BTN } = HeaderActions;

export const updateTitle = payload => ({
  type: UPDATE_TITLE,
  payload
});

export const pageBtn = payload => ({
  type: PAGE_BTN,
  payload
});
