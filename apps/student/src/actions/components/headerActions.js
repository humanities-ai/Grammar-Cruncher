import { HeaderActions } from "../types";
const { UPDATE_TITLE } = HeaderActions;

export const updateTitle = payload => ({
  type: UPDATE_TITLE,
  payload
});
