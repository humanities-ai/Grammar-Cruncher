import { AlertActions, AssignmentsFormActions } from "../types";
const { CLOSE_ALERT, UPDATE_ALERT } = AlertActions;

export const closeAlert = () => ({
  type: CLOSE_ALERT
});

export const updateAlert = payload => ({
  type: UPDATE_ALERT,
  payload
});
