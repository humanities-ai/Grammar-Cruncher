import { CoursesActions } from "../../actions/types";
const {
  ADD_COURSE_INFO,
  RESET_COURSE_INFO,
  UPDATE_COURSE_NAME,
  UPDATE_COURSE_SUBMISSION_STATUS
} = CoursesActions;

const initialState = {
  courseInfo: "",
  courseName: "",
  submitted: false
};

export default function(state = initialState, action) {
  switch (action.type) {
    case ADD_COURSE_INFO:
      return {
        ...state,
        courseInfo: action.courseInfo,
        courseName: action.courseName
      };
    case RESET_COURSE_INFO:
      return {
        ...state,
        courseInfo: "",
        courseName: "",
        submitted: false
      };
    case UPDATE_COURSE_NAME:
      return {
        ...state,
        courseName: action.payload
      };
    case UPDATE_COURSE_SUBMISSION_STATUS:
      return {
        ...state,
        submitted: action.payload
      };
    default:
      return state;
  }
}
