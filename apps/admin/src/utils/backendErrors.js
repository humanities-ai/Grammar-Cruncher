// R32 (D-1): rejected backend requests show in the alert banner.
import { AlertActions } from "../actions/types";
import { apiParser } from "./httpUtils";

const MARKER = "__backend_base_marker__";

const SESSION_EXPIRED =
  "Your session has expired. Sign in again in a new tab, then retry.";
const GENERIC = "The request failed. Please try again.";
const NO_RESPONSE = "Couldn't reach the server. Please try again.";

// apiParser picks the dev or production host; cut at the marker so a dev query string is ignored.
const backendBase = () => {
  const url = apiParser(MARKER);
  const at = url.indexOf(MARKER);
  return at === -1 ? "" : url.slice(0, at);
};

export const alertForRejection = error => {
  const response = error && error.response;
  if (!response) {
    return {
      message: NO_RESPONSE,
      type: "error",
      status: undefined,
      statusText: undefined
    };
  }
  const data = response.data;
  let message = GENERIC;
  if (response.status === 401) message = SESSION_EXPIRED;
  else if (data && typeof data.MSG === "string" && data.MSG !== "")
    message = data.MSG;
  return {
    message,
    type: "error",
    status: response.status,
    statusText: response.statusText
  };
};

const isBackendRequest = error => {
  const url = error && error.config && error.config.url;
  if (typeof url !== "string") return false;
  const base = backendBase();
  return base !== "" && url.indexOf(base) === 0;
};

export const installBackendErrorAlerts = (axios, store) => {
  axios.interceptors.response.use(undefined, error => {
    if (isBackendRequest(error)) {
      store.dispatch({
        type: AlertActions.UPDATE_ALERT,
        payload: alertForRejection(error)
      });
    }
    return Promise.reject(error);
  });
};
