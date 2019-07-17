import { GetActions } from "../types";
import { apiParser } from "../../utils/httpUtils";
import axios from "axios";
const { GET_ALL_ASSIGNMENTS, GET_COURSES } = GetActions;

export const getAllAssignments = () => {
  const API_HOST_URL = apiParser("assignment-student");
  const request = axios.get(API_HOST_URL);

  return dispatch =>
    request.then(({ data }) => {
      dispatch({
        type: GET_ALL_ASSIGNMENTS,
        payload: data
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
