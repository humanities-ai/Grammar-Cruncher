import { GetActions, SearchFilterActions } from "../types";
import { apiParser } from "../../utils/httpUtils";
import axios from "axios";

const {
  GET_ALL_ASSIGNMENTS,
  GET_SECTION_ASSIGNMENTS,
  GET_ALL_WORDS,
  GET_COURSES,
  GET_SPECIFIC_ASSIGNMENT,
  GET_SPECIFIC_WORD,
  GET_WORD_INFO,
  GET_PARADIGM,
  GET_TRANSLATION,
  GET_EXAMPLES,
  // SESSION_EXPIRED
} = GetActions;
const { UPDATE_FILTERED_LIST } = SearchFilterActions;

export const getAllAssignments = () => {
  const API_HOST_URL = apiParser("assignment-student");
  const request = axios.get(API_HOST_URL);

  return (dispatch) =>
    request
      .then(({ data }) => {
        dispatch({
          type: GET_ALL_ASSIGNMENTS,
          payload: data
        });
      })
      .catch((error) => {
        console.error("getAllAssignments failed:", error.message);
      });
};

export const getSectionAssignments = (payload) => {
  const API_HOST_URL = apiParser("assignment-section", {
    param2: payload
  });
  const request = axios.get(API_HOST_URL);

  return (dispatch) =>
    request
      .then(({ data }) => {
        dispatch({
          type: GET_SECTION_ASSIGNMENTS,
          payload: data
        });
      })
      .catch((error) => {
        console.error("getSectionAssignments failed:", error.message);
      });
};

export const getAssignment = (payload) => (dispatch) => {
  const API_HOST_URL = apiParser("assignment-student", {
    param2: payload
  });

  try {
    const request = axios.get(API_HOST_URL, {
      timeout: 5000
    });

    return request
      .then((res) => {
        return dispatch({
          type: GET_SPECIFIC_ASSIGNMENT,
          payload: res.data[0]
        });
      })
      .catch((error) => {
        console.log(error);
      });
  } catch (error) {
    console.log(error);
  }
};

export const getAllCourses = () => {
  const API_HOST_URL = apiParser("course");
  const request = axios.get(API_HOST_URL);

  return (dispatch) =>
    request
      .then(({ data }) => {
        dispatch({
          type: GET_COURSES,
          payload: data
        });
      })
      .catch((error) => {
        console.error("getAllCourses failed:", error.message);
      });
};

export const getAllWords = () => {
  const API_HOST_URL = apiParser("word");
  const request = axios.get(API_HOST_URL);

  return (dispatch) =>
    request
      .then(({ data }) => {
        dispatch({
          type: GET_ALL_WORDS,
          payload: data.words
        });

        dispatch({
          type: UPDATE_FILTERED_LIST,
          payload: data.words
        });
      })
      .catch((error) => {
        console.error("getAllWords failed:", error.message);
      });
};

const RULE_ENGINE_URL =
  process.env.REACT_APP_RULE_ENGINE_URL || "http://localhost:8000";

let examplesSeq = 0;

export const getExamples = (text) => (dispatch) => {
  if (!text || !text.trim()) {
    dispatch({ type: GET_EXAMPLES, payload: null });
    return Promise.resolve();
  }
  const seq = ++examplesSeq;
  const url = `${RULE_ENGINE_URL}/examples?text=${encodeURIComponent(text)}`;
  return axios
    .get(url)
    .then(({ data }) => {
      if (seq === examplesSeq) {
        dispatch({ type: GET_EXAMPLES, payload: data });
      }
    })
    .catch(() => {
      if (seq === examplesSeq) {
        dispatch({ type: GET_EXAMPLES, payload: { examples: [], query: text } });
      }
    });
};

let translationSeq = 0;

export const getTranslation = (text) => (dispatch) => {
  if (!text || !text.trim()) {
    translationSeq += 1;
    dispatch({ type: GET_TRANSLATION, payload: null });
    return Promise.resolve();
  }
  const seq = ++translationSeq;
  const url = `${RULE_ENGINE_URL}/translate?text=${encodeURIComponent(text)}`;
  return axios
    .get(url)
    .then(({ data }) => {
      if (seq === translationSeq) {
        dispatch({ type: GET_TRANSLATION, payload: data });
      }
    })
    .catch(() => {
      if (seq === translationSeq) {
        dispatch({ type: GET_TRANSLATION, payload: { translation: null, error: true } });
      }
    });
};

export const getWordInfo = (spelling) => (dispatch) => {
  const url = `${RULE_ENGINE_URL}/word-info?spelling=${encodeURIComponent(spelling)}`;
  return axios
    .get(url)
    .then(({ data }) => {
      dispatch({ type: GET_WORD_INFO, payload: data });
    })
    .catch(() => {
      dispatch({ type: GET_WORD_INFO, payload: { spelling, tokens: [], error: true } });
    });
};

export const getParadigm = (spelling) => (dispatch) => {
  dispatch({ type: GET_PARADIGM, payload: null });
  const url = `${RULE_ENGINE_URL}/paradigm?spelling=${encodeURIComponent(spelling)}`;
  return axios
    .get(url)
    .then(({ data }) => {
      dispatch({ type: GET_PARADIGM, payload: data });
    })
    .catch(() => {
      dispatch({ type: GET_PARADIGM, payload: { error: true } });
    });
};

export const getSpecificWord = (payload) => {
  const API_HOST_URL = apiParser("word", {
    param2: `spelling?spelling=${payload}`,
    devParam: "&"
  });

  const request = axios.get(`${API_HOST_URL}`);

  return (dispatch) =>
    request
      .then(({ data }) => {
        dispatch({
          type: GET_SPECIFIC_WORD,
          payload: data
        });
      })
      .catch((error) => {
        console.error("getSpecificWord failed:", error.message);
      });
};
