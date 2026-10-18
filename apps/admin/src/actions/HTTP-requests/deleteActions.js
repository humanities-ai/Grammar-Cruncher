import { AlertActions } from "../types";
import { GetActions } from "../types";
import { SearchFilterActions } from "../types";
import { getAllCourses, getSpecificWord } from "./getActions";
import axios from "axios";
import { apiParser, HTTP200Checker } from "../../utils/httpUtils";
const { UPDATE_ALERT } = AlertActions;
const { GET_ALL_ASSIGNMENTS, GET_ALL_VOCAB_LISTS } = GetActions;
const { RESET_SEARCH_FILTER, UPDATE_FILTERED_LIST } = SearchFilterActions;

export const deleteWord = payload => {
  const API_HOST_URL = apiParser("word", {
    param2: payload.pos,
    param3: payload.id
  });

  const request = axios.delete(`${API_HOST_URL}`);

  return dispatch => {
    request
      .then(data => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `${payload.spelling} successfully deleted!`
          : `Unable to delete word, please contact webmaster@ufl.edu. 
        Error code: ${data.status}, ${data.statusText}.`;
        const type = valid ? "success" : "error";

        dispatch({
          type: UPDATE_ALERT,
          payload: {
            message,
            type,
            status: data.status,
            statusText: data.statusText
          }
        });
      })
      .then(() => {
        dispatch(getSpecificWord(payload.spelling));
      });
  };
};

export const deleteCourse = payload => {
  const API_HOST_URL = apiParser("course", {
    param2: payload.id
  });

  const request = axios.delete(`${API_HOST_URL}`);

  return dispatch => {
    request
      .then(data => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `${payload.name} successfully deleted!`
          : `Unable to delete course, please contact webmaster@ufl.edu. 
        Error code: ${data.status}, ${data.statusText}.`;
        const type = valid ? "success" : "error";

        dispatch({
          type: UPDATE_ALERT,
          payload: {
            message,
            type,
            status: data.status,
            statusText: data.statusText
          }
        });
      })
      .then(() => dispatch(getAllCourses()));
  };
};

export const deleteModule = payload => {
  const API_HOST_URL = apiParser("module", {
    param2: payload.id
  });

  const request = axios.delete(`${API_HOST_URL}`);

  return dispatch => {
    request
      .then(data => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `Module successfully deleted!`
          : `Unable to delete module, please contact webmaster@ufl.edu. 
        Error code: ${data.status}, ${data.statusText}.`;
        const type = valid ? "success" : "error";

        dispatch({
          type: UPDATE_ALERT,
          payload: {
            message,
            type,
            status: data.status,
            statusText: data.statusText
          }
        });
      })
      .then(() => dispatch(getAllCourses()));
  };
};

export const deleteSection = payload => {
  const API_HOST_URL = apiParser("section", {
    param2: payload.id
  });

  const request = axios.delete(`${API_HOST_URL}`);

  return dispatch => {
    request
      .then(data => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `Section successfully deleted!`
          : `Unable to delete section, please contact webmaster@ufl.edu. 
        Error code: ${data.status}, ${data.statusText}.`;
        const type = valid ? "success" : "error";

        dispatch({
          type: UPDATE_ALERT,
          payload: {
            message,
            type,
            status: data.status,
            statusText: data.statusText
          }
        });
      })
      .then(() => dispatch(getAllCourses()));
  };
};

export const deleteVocabList = payload => dispatch => {
  const API_HOST_URL = apiParser("vocab", {
    param2: payload.id
  });
  const request = axios.delete(`${API_HOST_URL}`);

  return request.then(data => {
    // ALERT PROPS
    const valid = HTTP200Checker(data.status);
    const message = valid
      ? `${payload.name} successfully deleted!`
      : `Unable to delete vocab List, please contact webmaster@ufl.edu. 
    Error code: ${data.status}, ${data.statusText}.`;
    const type = valid ? "success" : "error";
    // GET WORDS PROPS
    const API_HOST_URL_GET = apiParser("vocab");
    const getRequest = axios.get(`${API_HOST_URL_GET}`);

    dispatch({
      type: UPDATE_ALERT,
      payload: {
        message,
        type,
        status: data.status,
        statusText: data.statusText
      }
    });

    return getRequest.then(({ data }) => {
      dispatch({
        type: GET_ALL_VOCAB_LISTS,
        payload: data
      });

      dispatch({
        type: RESET_SEARCH_FILTER
      });

      dispatch({
        type: UPDATE_FILTERED_LIST,
        payload: data
      });
    });
  });
};

export const deleteAssignment = payload => {
  const API_HOST_URL = apiParser("assignment-admin", {
    param2: payload
  });
  const request = axios.delete(`${API_HOST_URL}`);

  return dispatch =>
    request.then(data => {
      const valid = HTTP200Checker(data.status);
      const message = valid
        ? `Assignment successfully deleted!`
        : `Unable to delete assignment, please contact webmaster@ufl.edu. 
    Error code: ${data.status}, ${data.statusText}.`;
      const type = valid ? "success" : "error";

      const API_HOST_URL_GET = apiParser("assignment-admin");
      const getRequest = axios.get(`${API_HOST_URL_GET}`);

      dispatch({
        type: UPDATE_ALERT,
        payload: {
          message,
          type,
          status: data.status,
          statusText: data.statusText
        }
      });

      return getRequest.then(({ data }) => {
        dispatch({
          type: GET_ALL_ASSIGNMENTS,
          payload: data
        });

        dispatch({
          type: UPDATE_FILTERED_LIST,
          payload: data
        });
      });
    });
};
