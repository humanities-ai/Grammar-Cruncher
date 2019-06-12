import { SectionFormActions } from "../../actions/types";
const {
  RESET_SECTION_FORM,
  UPDATE_COURSE_NAME_FOR_SECTION,
  UPDATE_COURSE_OBJ_FOR_SECTION,
  UPDATE_SECTION_ID,
  UPDATE_SECTION_NAME,
  UPDATE_SECTION_SUBMISSION_STATUS
} = SectionFormActions;

const initialState = {
  courseName: "",
  sectionName: "",
  sectionID: undefined,
  submitted: false,
  courseObj: ""
};

export default function(state = initialState, action) {
  switch (action.type) {
    case UPDATE_COURSE_NAME_FOR_SECTION:
      return {
        ...state,
        courseName: action.payload
      };
    case UPDATE_SECTION_NAME:
      return {
        ...state,
        sectionName: action.payload
      };
    case UPDATE_SECTION_ID:
      return {
        ...state,
        sectionID: action.payload
      };
    case UPDATE_COURSE_OBJ_FOR_SECTION:
      return {
        ...state,
        courseObj: action.payload
      };
    case RESET_SECTION_FORM:
      return {
        ...state,
        courseName: "",
        sectionName: "",
        sectionID: undefined,
        courseObj: "",
        submitted: false
      };
    case UPDATE_SECTION_SUBMISSION_STATUS:
      return {
        ...state,
        submitted: action.payload
      };
    default:
      return state;
  }
}