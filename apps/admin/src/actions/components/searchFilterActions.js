import { SearchFilterActions } from "../types";
const {
  ALPHABETICAL_ADD_FILTER,
  ALPHABETICAL_REMOVE_FILTER,
  ASSIGNMENT_ADD_FILTER,
  ASSIGNMENT_REMOVE_FILTER,
  CLEAR_COURSE_SEARCH,
  CLEAR_FILTERED_LIST,
  CLEAR_MODULE_SEARCH,
  CLEAR_SECTION_SEARCH,
  COURSE_ADD_APPLIED_FILTER,
  COURSE_REMOVE_APPLIED_FILTER,
  END_DATE_ADD_APPLIED_FILTER,
  END_DATE_REMOVE_APPLIED_FILTER,
  GRADE_ADD_FILTER,
  GRADE_REMOVE_FILTER,
  MODULE_ADD_APPLIED_FILTER,
  MODULE_REMOVE_APPLIED_FILTER,
  POSFILTER_ADD_FILTER,
  POSFILTER_REMOVE_FILTER,
  PUBLISHED_ADD_FILTER,
  PUBLISHED_REMOVE_FILTER,
  REMOVE_COURSE_SEARCH_OBJ,
  REMOVE_MODULE_SEARCH_OBJ,
  REMOVE_SECTION_SEARCH_OBJ,
  RESET_SEARCH_FILTER,
  SECTION_ADD_APPLIED_FILTER,
  SECTION_REMOVE_APPLIED_FILTER,
  START_DATE_ADD_APPLIED_FILTER,
  START_DATE_REMOVE_APPLIED_FILTER,
  UPDATE_COURSE_SEARCH_OBJ,
  UPDATE_COURSE_SEARCH_VALUE,
  UPDATE_FILTERED_LIST,
  UPDATE_MODULE_SEARCH_OBJ,
  UPDATE_MODULE_SEARCH_VALUE,
  UPDATE_SECTION_SEARCH_OBJ,
  UPDATE_SECTION_SEARCH_VALUE,
  UPDATE_END_DATE,
  UPDATE_START_DATE
} = SearchFilterActions;

export const addAlphabeticalFilter = payload => ({
  type: ALPHABETICAL_ADD_FILTER,
  payload
});

export const removeAlphabeticalFilter = () => ({
  type: ALPHABETICAL_REMOVE_FILTER
});

export const addAssignmentFilter = payload => ({
  type: ASSIGNMENT_ADD_FILTER,
  payload
});

export const removeAssignmentFilter = () => ({
  type: ASSIGNMENT_REMOVE_FILTER
});

export const clearCourseSearch = () => ({
  type: CLEAR_COURSE_SEARCH
});

export const clearFilteredList = () => ({
  type: CLEAR_FILTERED_LIST
});

export const clearModuleSearch = () => ({
  type: CLEAR_MODULE_SEARCH
});

export const clearSectionSearch = () => ({
  type: CLEAR_SECTION_SEARCH
});

export const courseAddAppliedFilter = payload => ({
  type: COURSE_ADD_APPLIED_FILTER,
  payload
});

export const courseRemoveAppliedFilter = () => ({
  type: COURSE_REMOVE_APPLIED_FILTER
});

export const endDateAddAppliedFilter = payload => ({
  type: END_DATE_ADD_APPLIED_FILTER,
  payload
});

export const endDateRemoveAppliedFilter = () => ({
  type: END_DATE_REMOVE_APPLIED_FILTER
});

export const addGradeFilter = payload => ({
  type: GRADE_ADD_FILTER,
  payload
});

export const removeGradeFilter = () => ({
  type: GRADE_REMOVE_FILTER
});

export const moduleAddAppliedFilter = payload => ({
  type: MODULE_ADD_APPLIED_FILTER,
  payload
});

export const moduleRemoveAppliedFilter = () => ({
  type: MODULE_REMOVE_APPLIED_FILTER
});

export const addPOSFilter = payload => ({
  type: POSFILTER_ADD_FILTER,
  payload
});

export const removePOSFilter = payload => ({
  type: POSFILTER_REMOVE_FILTER,
  payload
});

export const addPublishedFilter = payload => ({
  type: PUBLISHED_ADD_FILTER,
  payload
});

export const removePublishedFilter = () => ({
  type: PUBLISHED_REMOVE_FILTER
});

export const removeCourseSearchObj = () => ({
  type: REMOVE_COURSE_SEARCH_OBJ
});

export const removeModuleSearchObj = () => ({
  type: REMOVE_MODULE_SEARCH_OBJ
});

export const removeSectionSearchObj = () => ({
  type: REMOVE_SECTION_SEARCH_OBJ
});

export const resetSearchFilter = () => ({
  type: RESET_SEARCH_FILTER
});

export const sectionAddAppliedFilter = payload => ({
  type: SECTION_ADD_APPLIED_FILTER,
  payload
});

export const sectionRemoveAppliedFilter = () => ({
  type: SECTION_REMOVE_APPLIED_FILTER
});

export const startDateAddAppliedFilter = payload => ({
  type: START_DATE_ADD_APPLIED_FILTER,
  payload
});

export const startDateRemoveAppliedFilter = () => ({
  type: START_DATE_REMOVE_APPLIED_FILTER
});

export const updateCourseSearchObj = payload => ({
  type: UPDATE_COURSE_SEARCH_OBJ,
  payload
});

export const updateCourseSearchValue = payload => ({
  type: UPDATE_COURSE_SEARCH_VALUE,
  payload
});

export const updateFilteredList = payload => ({
  type: UPDATE_FILTERED_LIST,
  payload
});

export const updateModuleSearchObj = payload => ({
  type: UPDATE_MODULE_SEARCH_OBJ,
  payload
});

export const updateModuleSearchValue = payload => ({
  type: UPDATE_MODULE_SEARCH_VALUE,
  payload
});

export const updateSectionSearchObj = payload => ({
  type: UPDATE_SECTION_SEARCH_OBJ,
  payload
});

export const updateSectionSearchValue = payload => ({
  type: UPDATE_SECTION_SEARCH_VALUE,
  payload
});

export const updateEndDate = payload => ({
  type: UPDATE_END_DATE,
  payload
});

export const updateStartDate = payload => ({
  type: UPDATE_START_DATE,
  payload
});


export const routeRemoveClassFilter = payload => {
  if (payload.startsWith("Course")) {
    return dispatch => {
      dispatch({
        type: CLEAR_COURSE_SEARCH
      });
      dispatch({
        type: COURSE_REMOVE_APPLIED_FILTER
      });
    };
  } else if (payload.startsWith("Module")) {
    return dispatch => {
      dispatch({
        type: CLEAR_MODULE_SEARCH
      });
      dispatch({
        type: MODULE_REMOVE_APPLIED_FILTER
      });
    };
  }
  // if not course or module, then payload is section
  else {
    return dispatch => {
      dispatch({
        type: CLEAR_SECTION_SEARCH
      });
      dispatch({
        type: SECTION_REMOVE_APPLIED_FILTER
      });
    };
  }
};

export const routeRemoveDateFilter = payload => {
  if (payload.startsWith("Start Date")) {
    return dispatch => {
      dispatch({
        type: UPDATE_START_DATE,
        payload: null
      });
      dispatch({
        type: START_DATE_REMOVE_APPLIED_FILTER
      });
    };
  }
  // if not start date then end date
  else {
    return dispatch => {
      dispatch({
        type: UPDATE_END_DATE,
        payload: null
      });
      dispatch({
        type: END_DATE_REMOVE_APPLIED_FILTER
      });
    };
  }
};
