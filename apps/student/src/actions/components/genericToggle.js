import { GenericActions } from "../types";
const { UPDATE_TOGGLE } = GenericActions;

export const updateGenericToggle = (payload) => ({
  type: UPDATE_TOGGLE,
  payload,
});
