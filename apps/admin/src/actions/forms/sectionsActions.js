import { SectionFormActions } from "../types";
const {
  RESET_SECTION_FORM,
  UPDATE_COURSE_NAME_FOR_SECTION,
  UPDATE_COURSE_OBJ_FOR_SECTION,
  UPDATE_SECTION_ID,
  UPDATE_SECTION_NAME,
  UPDATE_SECTION_SUBMISSION_STATUS
} = SectionFormActions;

export const resetSectionForm = () => ({
  type: RESET_SECTION_FORM
});

export const updateCourseName = payload => ({
  type: UPDATE_COURSE_NAME_FOR_SECTION,
  payload
});

export const updateCourseObj = payload => ({
  type: UPDATE_COURSE_OBJ_FOR_SECTION,
  payload
});

export const updateSectionID = payload => ({
  type: UPDATE_SECTION_ID,
  payload
});

export const updateSectionName = payload => ({
  type: UPDATE_SECTION_NAME,
  payload
});

export const updateSectionSubmissionStatus = payload => ({
  type: UPDATE_SECTION_SUBMISSION_STATUS,
  payload
});


