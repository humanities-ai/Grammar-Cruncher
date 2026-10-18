import { CoursesActions } from "../types";
const {
  ADD_COURSE_INFO,
  RESET_COURSE_INFO,
  UPDATE_COURSE_NAME,
  UPDATE_COURSE_SUBMISSION_STATUS
} = CoursesActions;

export const addCourseInfo = (courseInfo, courseName) => ({
  type: ADD_COURSE_INFO,
  courseInfo,
  courseName
});

export const resetCourseInfo = () => ({
  type: RESET_COURSE_INFO
});

export const updateCourseName = payload => ({
  type: UPDATE_COURSE_NAME,
  payload
});

export const updateCourseSubmissionStatus = payload => ({
  type: UPDATE_COURSE_SUBMISSION_STATUS,
  payload
});
