import { VocabListFormActions } from "../types";
const {
  CONFIG_ADD_ASSIGNED_TO,
  CONFIG_INFO_UPDATE_NAME,
  CONFIG_MODULE_SEARCH,
  CONFIG_REDIRECT,
  CONFIG_REMOVE_COURSE_MODULE_SEARCH,
  CONFIG_REMOVE_SINGLE_ASSIGNEDTO,
  CONFIG_RESET,
  CONFIG_RESET_COURSE_SEARCH,
  CONFIG_RESET_MODULE_SEARCH,
  CONFIG_UPDATE_ASSIGNEDTO,
  CONFIG_UPDATE_COURSE_SEARCH,
  CONFIG_UPDATE_LIST,
  VOCAB_REMOVE_MODIFIERLIST,
  VOCAB_REMOVE_NOUNLIST_ITEM,
  VOCAB_REMOVE_VERBLIST_ITEM,
  VOCAB_REPLACE_MODIFIERLIST,
  VOCAB_REPLACE_NOUNLIST,
  VOCAB_REPLACE_VERBLIST,
  VOCAB_RESET,
  VOCAB_SUBMISSION_STATUS,
  VOCAB_UPDATE_LIST,
  VOCAB_UPDATE_MODIFIERLIST,
  VOCAB_UPDATE_NOUNLIST,
  VOCAB_UPDATE_REDIRECT,
  VOCAB_UPDATE_VERBLIST
} = VocabListFormActions;

export const addAssignedTo = payload => ({
  type: CONFIG_ADD_ASSIGNED_TO,
  payload
});

export const updateVocabListName = payload => ({
  type: CONFIG_INFO_UPDATE_NAME,
  payload
});

export const updateModuleSearch = payload => ({
  type: CONFIG_MODULE_SEARCH,
  payload
});

export const redirectToConfigList = payload => ({
  type: CONFIG_REDIRECT,
  payload
});

export const removeCourseModuleSearch = () => ({
  type: CONFIG_REMOVE_COURSE_MODULE_SEARCH
});

export const removeSingleAssignedTo = payload => ({
  type: CONFIG_REMOVE_SINGLE_ASSIGNEDTO,
  payload
});

export const resetGeneralVocabInfo = () => ({
  type: CONFIG_RESET
});

export const resetCourseSearch = () => ({
  type: CONFIG_RESET_COURSE_SEARCH
});

export const resetModuleSearch = () => ({
  type: CONFIG_RESET_MODULE_SEARCH
});

export const updateAssignedTo = payload => ({
  type: CONFIG_UPDATE_ASSIGNEDTO,
  payload
});

export const updateCourseSearch = payload => ({
  type: CONFIG_UPDATE_COURSE_SEARCH,
  payload
});

export const updateGeneralInfoList = payload => ({
  type: CONFIG_UPDATE_LIST,
  payload
});

export const removeModifierListItem = payload => ({
  type: VOCAB_REMOVE_MODIFIERLIST,
  payload
});

export const removeNounListItem = payload => ({
  type: VOCAB_REMOVE_NOUNLIST_ITEM,
  payload
});

export const removeVerbListItem = payload => ({
  type: VOCAB_REMOVE_VERBLIST_ITEM,
  payload
});

export const replaceModifierList = payload => ({
  type: VOCAB_REPLACE_MODIFIERLIST,
  payload
});

export const replaceNounList = payload => ({
  type: VOCAB_REPLACE_NOUNLIST,
  payload
});

export const replaceVerbList = payload => ({
  type: VOCAB_REPLACE_VERBLIST,
  payload
});

export const resetAddRemoveVocabList = () => ({
  type: VOCAB_RESET
});

export const updateVocabFormSubmissionStatus = payload => ({
  type: VOCAB_SUBMISSION_STATUS,
  payload
});

export const updateList = payload => ({
  type: VOCAB_UPDATE_LIST, 
  payload
});

export const updateModifierList = payload => ({
  type: VOCAB_UPDATE_MODIFIERLIST,
  payload
});

export const updateNounList = payload => ({
  type: VOCAB_UPDATE_NOUNLIST,
  payload
});

export const updateVocabListRedirect = payload => ({
  type: VOCAB_UPDATE_REDIRECT,
  payload
});

export const updateVerbList = payload => ({
  type: VOCAB_UPDATE_VERBLIST,
  payload
});
