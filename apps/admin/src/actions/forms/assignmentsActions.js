import { AssignmentsFormActions } from "../types";
const {
  ADD_ASSIGNMENT_POSITION,
  ASSIGNMENT_FORM_REDIRECT,
  RESET_ASSIGNMENT_FORM,
  UPDATE_ASSIGNMENT_COURSE_OBJ,
  UPDATE_ASSIGNMENT_COURSE_VALUE,
  UPDATE_ASSIGNMENT_DIRECTIONS,
  UPDATE_ASSIGNMENT_END_DATE,
  UPDATE_ASSIGNMENT_FORM,
  UPDATE_ASSIGNMENT_GRADE_TYPE,
  UPDATE_ASSIGNMENT_MODULE_OBJ,
  UPDATE_ASSIGNMENT_MODULE_VALUE,
  UPDATE_ASSIGNMENT_PASSAGE,
  UPDATE_ASSIGNMENT_POSITION_HELP_TEXT,
  UPDATE_ASSIGNMENT_POSITION_LABELS,
  UPDATE_ASSIGNMENT_POSITIONS,
  UPDATE_ASSIGNMENT_POSITION_SELECTED_OPTION,
  UPDATE_ASSIGNMENT_POSITION_MAPPING,
  UPDATE_ASSIGNMENT_SECTION_OBJ,
  UPDATE_ASSIGNMENT_SECTION_VALUE,
  UPDATE_ASSIGNMENT_SELECTED_VOCAB_LIST,
  UPDATE_ASSIGNMENT_START_DATE,
  UPDATE_ASSIGNMENT_SUBMITTED,
  UPDATE_ASSIGNMENT_TYPE,
  UPDATE_ASSIGNMENT_NAME,
  UPDATE_ASSIGNMENT_PUBLISH,
  UPDATE_ASSIGNMENT_RECYCLE,
  UPDATE_ASSIGNMENT_RECYCLE_ORDER,
  UPDATE_ASSIGNMENT_RECYCLE_COUNT
} = AssignmentsFormActions;

export const addAssignmentPosition = () => ({
  type: ADD_ASSIGNMENT_POSITION
});

export const assignmentFormRedirect = payload => ({
  type: ASSIGNMENT_FORM_REDIRECT,
  payload
});

export const resetAssignmentForm = () => ({
  type: RESET_ASSIGNMENT_FORM
});

export const updateAssignmentCourseObj = payload => ({
  type: UPDATE_ASSIGNMENT_COURSE_OBJ,
  payload
});

export const updateAssignmentCourseName = payload => ({
  type: UPDATE_ASSIGNMENT_COURSE_VALUE,
  payload
});

export const updateAssignmentDirections = payload => ({
  type: UPDATE_ASSIGNMENT_DIRECTIONS,
  payload
});

export const updateAssignmentEndDate = payload => ({
  type: UPDATE_ASSIGNMENT_END_DATE,
  payload
});

export const updateAssignmentForm = payload => ({
  type: UPDATE_ASSIGNMENT_FORM,
  payload
});

export const updateAssignmentGradeType = payload => ({
  type: UPDATE_ASSIGNMENT_GRADE_TYPE,
  payload
});

export const updateAssignmentModuleObj = payload => ({
  type: UPDATE_ASSIGNMENT_MODULE_OBJ,
  payload
});

export const updateAssignmentModuleName = payload => ({
  type: UPDATE_ASSIGNMENT_MODULE_VALUE,
  payload
});

export const updateAssignmentPassage = payload => ({
  type: UPDATE_ASSIGNMENT_PASSAGE,
  payload
});

export const updateAssignmentPositionHelpText = (value, index) => ({
  type: UPDATE_ASSIGNMENT_POSITION_HELP_TEXT,
  value,
  index
});

export const updateAssignmentPositionLabels = () => ({
  type: UPDATE_ASSIGNMENT_POSITION_LABELS
});

export const updateAssignmentPositions = payload => ({
  type: UPDATE_ASSIGNMENT_POSITIONS,
  payload
});

export const updateAssignmentPositionSelectedOption = (value, index) => ({
  type: UPDATE_ASSIGNMENT_POSITION_SELECTED_OPTION,
  value,
  index
});

export const updateAssignmentPositionMapping = (value, index) => ({
  type: UPDATE_ASSIGNMENT_POSITION_MAPPING,
  value,
  index
});

export const updateAssignmentSectionObj = payload => ({
  type: UPDATE_ASSIGNMENT_SECTION_OBJ,
  payload
});

export const updateAssignmentSectionName = payload => ({
  type: UPDATE_ASSIGNMENT_SECTION_VALUE,
  payload
});

export const updateAssignmentSelectedRow = payload => ({
  type: UPDATE_ASSIGNMENT_SELECTED_VOCAB_LIST,
  payload
});

export const updateAssignmentStartDate = payload => ({
  type: UPDATE_ASSIGNMENT_START_DATE,
  payload
});

export const updateAssignmentSubmitted = payload => ({
  type: UPDATE_ASSIGNMENT_SUBMITTED,
  payload
});

export const updateAssignmentType = payload => ({
  type: UPDATE_ASSIGNMENT_TYPE,
  payload
});

export const updateAssignmentName = payload => ({
  type: UPDATE_ASSIGNMENT_NAME,
  payload
});

export const updateAssignmentPublish = payload => ({
  type: UPDATE_ASSIGNMENT_PUBLISH,
  payload
});

export const updateAssignmentRecycle = payload => ({
  type: UPDATE_ASSIGNMENT_RECYCLE,
  payload
});

export const updateAssignmentRecycleOrder = payload => ({
  type: UPDATE_ASSIGNMENT_RECYCLE_ORDER,
  payload
});

export const updateAssignmentRecycleCount = (basket, value) => ({
  type: UPDATE_ASSIGNMENT_RECYCLE_COUNT,
  payload: { basket, value }
});
