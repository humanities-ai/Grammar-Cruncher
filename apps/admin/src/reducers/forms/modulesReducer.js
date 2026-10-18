import { ModuleFormActions } from "../../actions/types";
const {
  RESET_MODULE_FORM,
  UPDATE_COURSE_NAME_FOR_MODULE,
  UPDATE_COURSE_OBJ_FOR_MODULE,
  UPDATE_MODULE_ID,
  UPDATE_MODULE_NAME,
  UPDATE_MODULE_SUBMISSION_STATUS
} = ModuleFormActions;

const initialState = {
  courseName: "",
  moduleName: "",
  moduleID: undefined,
  courseObj: "",
  submitted: false
};

export default function(state = initialState, action) {
  switch (action.type) {
    case UPDATE_COURSE_NAME_FOR_MODULE:
      return {
        ...state,
        courseName: action.payload
      };
    case UPDATE_MODULE_NAME:
      return {
        ...state,
        moduleName: action.payload
      };
    case UPDATE_MODULE_ID:
      return {
        ...state,
        moduleID: action.payload
      };
    case UPDATE_COURSE_OBJ_FOR_MODULE:
      return {
        ...state,
        courseObj: action.payload
      };
    case RESET_MODULE_FORM:
      return {
        ...state,
        courseName: "",
        moduleName: "",
        moduleID: undefined,
        courseObj: "",
        submitted: false
      };
    case UPDATE_MODULE_SUBMISSION_STATUS: 
      return {
        ...state,
        submitted: action.payload
      };
    default:
      return state;
  }
}