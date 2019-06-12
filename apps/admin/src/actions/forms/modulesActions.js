import { ModuleFormActions } from "../types";
const {
  RESET_MODULE_FORM,
  UPDATE_COURSE_NAME_FOR_MODULE,
  UPDATE_COURSE_OBJ_FOR_MODULE,
  UPDATE_MODULE_ID,
  UPDATE_MODULE_NAME,
  UPDATE_MODULE_SUBMISSION_STATUS
} = ModuleFormActions;

export const updateCourseName = payload => ({
  type: UPDATE_COURSE_NAME_FOR_MODULE,
  payload
});

export const updateModuleName = payload => ({
  type: UPDATE_MODULE_NAME,
  payload
});

export const updateModuleID = payload => ({
  type: UPDATE_MODULE_ID,
  payload
});

export const updateCourseObj = payload => ({
  type: UPDATE_COURSE_OBJ_FOR_MODULE,
  payload
});

export const resetModuleForm = () => ({
  type: RESET_MODULE_FORM
});

export const updateModuleSubmissionStatus = payload => ({
  type: UPDATE_MODULE_SUBMISSION_STATUS,
  payload
});