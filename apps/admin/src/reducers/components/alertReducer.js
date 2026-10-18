import { AlertActions } from "../../actions/types";
const { CLOSE_ALERT, UPDATE_ALERT } = AlertActions;

const initialState = {
  message: undefined,
  type: undefined,
  status: undefined,
  statusText: undefined
};

export default function(state = initialState, action) {
  switch (action.type) {
    case CLOSE_ALERT:
      return {
        ...state,
        message: undefined,
        type: undefined,
        status: undefined,
        statusText: undefined
      };
    case UPDATE_ALERT:
      return {
        ...state,
        message: action.payload.message,
        type: action.payload.type,
        status: action.payload.status,
        statusText: action.payload.statusText
      };
    default:
      return state;
  }
}
