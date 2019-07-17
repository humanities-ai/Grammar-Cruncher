import { GetActions } from "../../actions/types";
const { GET_ALL_ASSIGNMENTS, GET_COURSES } = GetActions;

const initialState = {
  allAssignments: [],
  allCourses: []
};

export default function(state = initialState, action) {
  switch (action.type) {
    case GET_ALL_ASSIGNMENTS:
      return {
        ...state,
        allAssignments: action.payload
      };
    case GET_COURSES:
      return {
        ...state,
        allCourses: action.payload
      };
    default:
      return state;
  }
}
