import { AlertActions } from "../types";
import { VocabListFormActions } from "../types";
import axios from "axios";
import { apiParser, HTTP200Checker } from "../../utils/httpUtils";
import {
  getAllAssignments,
  getAllCourses,
  getAllWords,
  getSpecificWord,
} from "./getActions";
import { updateDictionarySubmissionStatus } from "../forms/dictionaryActions";
import { updateCourseSubmissionStatus } from "../forms/coursesActions";
import { updateModuleSubmissionStatus } from "../forms/modulesActions";
import { updateSectionSubmissionStatus } from "../forms/sectionsActions";
import { updateAssignmentSubmitted } from "../forms/assignmentsActions";
const { UPDATE_ALERT } = AlertActions;
const { VOCAB_UPDATE_LIST } = VocabListFormActions;

// #################### SUBMIT WORD ####################
export const submitWord = (word) => {
  let payload = {
    spelling: word.shared.spelling,
    definition: word.shared.definition,
    link:
      !word.shared.definitionLinks.length ||
      word.shared.definitionLinks === undefined
        ? [{ text: "", url: "" }]
        : word.shared.definitionLinks.map((link) => {
            return {
              text: link.text,
              url: link.url,
            };
          }),
  };

  switch (word.shared.POSSelection[0]) {
    case "Article":
      payload = {
        ...payload,
        grammaticalcase: word.posInfo.caseSelection[0].toLowerCase(),
        number: word.posInfo.numberSelection[0].toLowerCase(),
        gender: word.posInfo.genderSelection[0].toLowerCase(),
        interrogative:
          word.posInfo.interrogativeSelection[0] === "False" ? 0 : 1,
        definite: word.posInfo.definitenessSelection[0] !== "Definite" ? 0 : 1,
        negative: !word.posInfo.negativeSelection.length ? 0 : 1,
        person: word.posInfo.personSelection[0].toLowerCase(),
        proximity: word.posInfo.proximitySelection[0].toLowerCase(),
      };
      break;
    case "Modifier":
      payload = {
        ...payload,
        tmp: word.posInfo.typeSelection[0],
      };
      break;
    case "Noun":
      payload = {
        ...payload,
        weak: !word.posInfo.weakSelection.length ? 0 : 1,
        gender: word.posInfo.genderSelection[0],
        form: [],
      };
      break;
    case "Preposition":
      payload = {
        ...payload,
        grammaticalcase: word.posInfo.typeSelection[0],
      };
      break;
    case "Pronoun":
      payload = {
        ...payload,
        gender: word.posInfo.genderSelection[0],
        number: word.posInfo.numberSelection[0],
        grammaticalcase: word.posInfo.caseSelection[0],
        person: word.posInfo.personSelection[0],
        reflexive: !word.posInfo.reflexiveSelection.length ? 0 : 1,
      };
      break;
    case "Verb":
      payload = {
        ...payload,
        auxiliary: !word.posInfo.auxiliarySelection.length ? 0 : 1,
        form: [],
      };
      break;
    default:
      payload = undefined;
  }

  // If adding word, post and update alert banner
  if (word.submissionType === "add") {
    const API_HOST_URL = apiParser("word", {
      param2: word.shared.POSSelection[0].toLowerCase(),
    });

    const request = axios.post(`${API_HOST_URL}`, payload);

    return (dispatch) => {
      request
        .then((data) => {
          const valid = HTTP200Checker(data.status);
          const message = valid
            ? `${word.shared.spelling} successfully added!`
            : `Unable to add word, please contact webmaster@ufl.edu. 
          Error code: ${data.status}, ${data.statusText}.`;
          const type = valid ? "success" : "error";

          dispatch({
            type: UPDATE_ALERT,
            payload: {
              message,
              type,
              status: data.status,
              statusText: data.statusText,
            },
          });
        })
        .then(() => dispatch(getAllWords()))
        .then(() => dispatch(updateDictionarySubmissionStatus(true)));
    };

    // If editing word, put and update alert banner
  } else if (word.submissionType === "edit") {
    payload = {
      ...payload,
      pos: word.shared.POSSelection[0].toLowerCase(), // new
    };

    const API_HOST_URL = apiParser("word", {
      param2: word.originalPOS.toLowerCase(), //old
      param3: word.posID,
    });

    const request = axios.put(`${API_HOST_URL}`, payload);

    return (dispatch) => {
      request
        .then((data) => {
          const valid = HTTP200Checker(data.status);
          const message = valid
            ? `${word.shared.spelling} successfully modified!`
            : `Unable to modify word, please contact webmaster@ufl.edu. 
          Error code: ${data.status}, ${data.statusText}.`;
          const type = valid ? "success" : "error";

          dispatch({
            type: UPDATE_ALERT,
            payload: {
              message,
              type,
              status: data.status,
              statusText: data.statusText,
            },
          });
        })
        .then(() => {
          dispatch(getSpecificWord(payload.spelling));
        })
        .then(() => {
          dispatch(updateDictionarySubmissionStatus(true));
        });
    };
  }
};

// #################### SUBMIT COURSE ####################
export const addCourseName = (payload) => {
  const API_HOST_URL = apiParser("course");

  const request = axios.post(`${API_HOST_URL}`, payload);

  return (dispatch) => {
    request
      .then((data) => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `Course successfully added!`
          : `Unable to add course, please contact webmaster@ufl.edu. 
        Error code: ${data.status}, ${data.statusText}.`;
        const type = valid ? "success" : "error";

        dispatch({
          type: UPDATE_ALERT,
          payload: {
            message,
            type,
            status: data.status,
            statusText: data.statusText,
          },
        });
      })
      .then(() => dispatch(getAllCourses()))
      .then(() => {
        dispatch(updateCourseSubmissionStatus(true));
      });
  };
};

// #################### SUBMIT MODULE ####################
export const addModuleName = (payload) => {
  const req = {
    courseid: payload.id,
    name: payload.name,
  };

  const API_HOST_URL = apiParser("module");

  const request = axios.post(`${API_HOST_URL}`, req);

  return (dispatch) => {
    request
      .then((data) => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `Module successfully added!`
          : `Unable to add module, please contact webmaster@ufl.edu. 
        Error code: ${data.status}, ${data.statusText}.`;
        const type = valid ? "success" : "error";

        dispatch({
          type: UPDATE_ALERT,
          payload: {
            message,
            type,
            status: data.status,
            statusText: data.statusText,
          },
        });
      })
      .then(() => dispatch(getAllCourses()))
      .then(() => dispatch(updateModuleSubmissionStatus(true)));
  };
};

// #################### SUBMIT SECTION ####################
export const addSectionName = (payload) => {
  const req = {
    courseid: payload.id,
    name: payload.name,
  };

  const API_HOST_URL = apiParser("section");

  const request = axios.post(`${API_HOST_URL}`, req);

  return (dispatch) => {
    request
      .then((data) => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `Section successfully added!`
          : `Unable to add section, please contact webmaster@ufl.edu. 
        Error code: ${data.status}, ${data.statusText}.`;
        const type = valid ? "success" : "error";

        dispatch({
          type: UPDATE_ALERT,
          payload: {
            message,
            type,
            status: data.status,
            statusText: data.statusText,
          },
        });
      })
      .then(() => dispatch(getAllCourses()))
      .then(() => dispatch(updateSectionSubmissionStatus(true)));
  };
};

// #################### SUBMIT VOCAB LIST ####################
export const addVocabList = (payload) => (dispatch) => {
  const API_HOST_URL_ADD = apiParser("vocab");
  const postRequest = axios.post(`${API_HOST_URL_ADD}`, payload);

  return postRequest.then(({ data }) => {
    const id = data.id;
    const API_HOST_URL_GET = apiParser("vocab");
    const getRequest = axios.get(`${API_HOST_URL_GET}`);

    return getRequest.then(({ data }) => {
      const result = data.filter((item) => item.id === id);
      dispatch({
        type: VOCAB_UPDATE_LIST,
        payload: result[0],
      });
    });
  });
};

// #################### SUBMIT ASSIGNMENT ####################
export const addAssignment = (payload) => {
  const API_HOST_URL = apiParser("assignment-admin");
  const request = axios.post(`${API_HOST_URL}`, payload);

  return (dispatch) =>
    request
      .then((data) => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `Assignment successfully added!`
          : `Unable to add assignment, please contact webmaster@ufl.edu. 
        Error code: ${data.status}, ${data.statusText}.`;
        const type = valid ? "success" : "error";

        dispatch({
          type: UPDATE_ALERT,
          payload: {
            message,
            type,
            status: data.status,
            statusText: data.statusText,
          },
        });
      })
      .then(() => dispatch(getAllAssignments()))
      .then(() => dispatch(updateAssignmentSubmitted(true)));
};
