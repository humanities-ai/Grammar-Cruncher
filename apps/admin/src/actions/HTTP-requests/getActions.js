import { GetActions } from "../types";
import { SearchFilterActions } from "../types";
import { AssignmentsFormActions } from "../types";
import { apiParser } from "../../utils/httpUtils";
import axios from "axios";
const {
  GET_ALL_ASSIGNMENTS,
  GET_ALL_WORDS,
  GET_ALL_VOCAB_LISTS,
  GET_COURSES,
  GET_SPECIFIC_ASSIGNMENT,
  GET_SPECIFIC_WORD,
  GET_STATS
} = GetActions;
const { UPDATE_FILTERED_LIST } = SearchFilterActions;
const { ASSIGNMENT_FORM_REDIRECT } = AssignmentsFormActions;

export const getAllAssignments = () => {
  const API_HOST_URL = apiParser("assignment-admin");
  const request = axios.get(API_HOST_URL);

  return dispatch =>
    request.then(({ data }) => {
      dispatch({
        type: GET_ALL_ASSIGNMENTS,
        payload: data
      });

      dispatch({
        type: UPDATE_FILTERED_LIST,
        payload: data
      });
    });
};

export const getAssignment = payload => {
  const API_HOST_URL = apiParser("assignment-admin", {
    param2: payload
  });
  const request = axios.get(API_HOST_URL);

  return dispatch => {
    request.then(({ data }) => {
      dispatch({
        type: GET_SPECIFIC_ASSIGNMENT,
        payload: data
      });

      dispatch({
        type: ASSIGNMENT_FORM_REDIRECT,
        payload: true
      });
    });
  };
};

export const getAllWords = () => {
  const API_HOST_URL = apiParser("word");
  const request = axios.get(API_HOST_URL);

  return dispatch =>
    request.then(({ data }) => {
      dispatch({
        type: GET_ALL_WORDS,
        payload: data.words
      });

      dispatch({
        type: UPDATE_FILTERED_LIST,
        payload: data.words
      });
    });
};

export const getAllCourses = () => {
  const API_HOST_URL = apiParser("course");
  const request = axios.get(API_HOST_URL);

  return dispatch =>
    request.then(({ data }) => {
      dispatch({
        type: GET_COURSES,
        payload: data
      });
    });
};

export const getSpecificWord = payload => {
  const API_HOST_URL = apiParser("word", {
    param2: `spelling?spelling=${payload}`,
    devParam: "&"
  });

  const request = axios.get(`${API_HOST_URL}`);

  return dispatch => {
    request.then(data => {
      console.log(data);
      console.log(JSON.parse(data.request.response));
      dispatch({
        type: GET_SPECIFIC_WORD,
        payload: data.data
      });
    });
  };
};

export const getVocabLists = () => {
  const API_HOST_URL = apiParser("vocab");
  const request = axios.get(API_HOST_URL);

  return dispatch =>
    request.then(({ data }) => {
      dispatch({
        type: GET_ALL_VOCAB_LISTS,
        payload: data
      });

      dispatch({
        type: UPDATE_FILTERED_LIST,
        payload: data
      });
    });
};

export const getStats = () => {
  const API_HOST_URL = apiParser("stat");
  const request = axios.get(API_HOST_URL);

  return dispatch =>
    request.then(({ data }) => {
      dispatch({
        type: GET_STATS,
        payload: data
      });
    });
};
