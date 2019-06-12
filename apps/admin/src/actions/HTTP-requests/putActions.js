import { AlertActions } from "../types";
import axios from "axios";
import { apiParser, HTTP200Checker } from "../../utils/httpUtils";
import { getAllCourses, getAllAssignments } from "./getActions";
import { updateCourseSubmissionStatus } from "../forms/coursesActions";
import { updateModuleSubmissionStatus } from "../forms/modulesActions";
import { updateSectionSubmissionStatus } from "../forms/sectionsActions";
import { updateVocabFormSubmissionStatus } from "../forms/vocabListActions";
import { updateAssignmentSubmitted } from "../forms/assignmentsActions";
const { UPDATE_ALERT } = AlertActions;

// #################### UPDATE COURSE ####################
export const updateCourseName = payload => {
  const API_HOST_URL = apiParser("course", {
    param2: payload.id
  });

  const request = axios.put(`${API_HOST_URL}`, { name: payload.name });

  return dispatch => {
    request
      .then(data => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `course successfully modified!`
          : `Unable to modify course, please contact webmaster@ufl.edu. 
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
      .then(() => dispatch(getAllCourses()))
      .then(() => {
        dispatch(updateCourseSubmissionStatus(true));
      });
  };
};

// #################### UPDATE MODULE ####################
export const updateModuleName = payload => {
  const req = {
    name: payload.name,
    courseid: payload.courseid
  };

  const API_HOST_URL = apiParser("module", {
    param2: payload.moduleid
  });

  const request = axios.put(`${API_HOST_URL}`, req);

  return dispatch => {
    request
      .then(data => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `module successfully modified!`
          : `Unable to modify module, please contact webmaster@ufl.edu. 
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
      .then(() => dispatch(getAllCourses()))
      .then(() => dispatch(updateModuleSubmissionStatus(true)));
  };
};

// #################### UPDATE SECTION ####################
export const updateSectionName = payload => {
  const req = {
    name: payload.name,
    courseid: payload.courseid
  };

  const API_HOST_URL = apiParser("section", {
    param2: payload.sectionid
  });

  const request = axios.put(`${API_HOST_URL}`, req);

  return dispatch => {
    request
      .then(data => {
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `Section successfully modified!`
          : `Unable to modify section, please contact webmaster@ufl.edu. 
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
      .then(() => dispatch(getAllCourses()))
      .then(() => dispatch(updateSectionSubmissionStatus(true)));
  };
};

// #################### UPDATE CONFIG VOCAB ####################
export const updateConfigVocab = (payload, id, name) => dispatch => {
  const API_HOST_URL = apiParser("vocab", {
    param2: id
  });

  const request = axios.put(`${API_HOST_URL}`, payload);

  return request
    .then(data => {
      // ALERT PROPS
      const valid = HTTP200Checker(data.status);
      const message = valid
        ? `${name} successfully updated!`
        : `Unable to update vocab List, please contact webmaster@ufl.edu. 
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
    .then(() => dispatch(updateVocabFormSubmissionStatus(true)));
};

export const updateVocabList = ({
  id,
  name,
  nounlist,
  verblist,
  modifierlist
}) => dispatch => {
  const API_HOST_URL = apiParser("vocablist", {
    param2: id
  });

  const request = axios.put(`${API_HOST_URL}`, {
    nounlist: nounlist.map(item => ({
      posid: item.posid
    })),
    verblist: verblist.map(item => ({
      posid: item.posid
    })),
    modifierlist: modifierlist.map(item => ({
      posid: item.posid,
      pos: item.pos
    }))
  });

  return request
    .then(data => {
      // ALERT PROPS
      const valid = HTTP200Checker(data.status);
      const message = valid
        ? `${name} successfully updated!`
        : `Unable to update vocab List, please contact webmaster@ufl.edu. 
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
    .then(() => dispatch(updateVocabFormSubmissionStatus(true)));
};

export const updateAssignment = (id, body) => {
  const API_HOST_URL = apiParser("assignment-admin", {
    param2: id
  });

  const request = axios.put(`${API_HOST_URL}`, body);

  return dispatch =>
    request
      .then(data => {
        // ALERT PROPS
        const valid = HTTP200Checker(data.status);
        const message = valid
          ? `Assignment successfully updated!`
          : `Unable to update assignment, please contact webmaster@ufl.edu. 
        Error code: ${data.status}, ${data.statusText}.`;
        const type = valid ? "success" : "error";

        console.log(data);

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
      .then(() => dispatch(getAllAssignments()))
      .then(() => dispatch(updateAssignmentSubmitted(true)));
};
