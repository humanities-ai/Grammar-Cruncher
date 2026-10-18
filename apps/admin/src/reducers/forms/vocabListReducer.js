import { VocabListFormActions } from "../../actions/types";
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

const initialState = {
  name: "",
  searchCourseTerm: "",
  searchCourseObj: "",
  searchModuleTerm: "",
  searchModuleObj: "",
  submitted: false,
  assignedTo: [],
  configList: "",
  configRedirect: false,
  vocabList: "",
  id: "",
  vocabRedirect: false
};

export default function(state = initialState, action) {
  switch (action.type) {
    case CONFIG_ADD_ASSIGNED_TO:
      return {
        ...state,
        assignedTo: action.payload
      };

    case CONFIG_INFO_UPDATE_NAME:
      return {
        ...state,
        name: action.payload
      };

    case CONFIG_MODULE_SEARCH:
      return {
        ...state,
        searchModuleTerm: action.payload.searchTerm,
        searchModuleObj: action.payload.searchObj
      };

    case CONFIG_REDIRECT:
      return {
        ...state,
        configRedirect: action.payload
      };

    case CONFIG_REMOVE_COURSE_MODULE_SEARCH:
      return {
        ...state,
        searchCourseTerm: "",
        searchCourseObj: "",
        searchModuleTerm: "",
        searchModuleObj: ""
      };

    case CONFIG_REMOVE_SINGLE_ASSIGNEDTO:
      return {
        ...state,
        assignedTo: state.assignedTo.filter(
          (item, index) => index !== action.payload
        )
      };

    case CONFIG_RESET:
      return {
        ...state,
        name: "",
        searchCourseTerm: "",
        searchCourseObj: "",
        searchModuleTerm: "",
        searchModuleObj: "",
        assignedTo: [],
        configList: "",
        configRedirect: false
      };

    case CONFIG_RESET_COURSE_SEARCH:
      return {
        ...state,
        searchCourseTerm: "",
        searchCourseObj: ""
      };

    case CONFIG_RESET_MODULE_SEARCH:
      return {
        ...state,
        searchModuleTerm: "",
        searchModuleObj: ""
      };

    case CONFIG_UPDATE_ASSIGNEDTO:
      return {
        ...state,
        assignedTo: [...state.assignedTo, action.payload]
      };

    case CONFIG_UPDATE_COURSE_SEARCH:
      return {
        ...state,
        searchCourseTerm: action.payload.searchTerm,
        searchCourseObj: action.payload.searchObj
      };

    case CONFIG_UPDATE_LIST:
      return {
        ...state,
        configList: action.payload
      };

    case VOCAB_REMOVE_MODIFIERLIST:
      return {
        ...state,
        vocabList: {
          ...state.vocabList,
          modifierlist: state.vocabList.modifierlist.filter(item =>
            item.posid === action.payload.posid &&
            item.pos === action.payload.pos
              ? false
              : true
          )
        }
      };

    case VOCAB_REMOVE_NOUNLIST_ITEM:
      return {
        ...state,
        vocabList: {
          ...state.vocabList,
          nounlist: state.vocabList.nounlist.filter(
            item => item.posid !== action.payload
          )
        }
      };

    case VOCAB_REMOVE_VERBLIST_ITEM:
      return {
        ...state,
        vocabList: {
          ...state.vocabList,
          verblist: state.vocabList.verblist.filter(
            item => item.posid !== action.payload
          )
        }
      };

    case VOCAB_REPLACE_MODIFIERLIST:
      return {
        ...state,
        vocabList: {
          ...state.vocabList,
          modifierlist: action.payload
        }
      };

    case VOCAB_REPLACE_NOUNLIST:
      return {
        ...state,
        vocabList: {
          ...state.vocabList,
          nounlist: action.payload
        }
      };

    case VOCAB_REPLACE_VERBLIST:
      return {
        ...state,
        vocabList: {
          ...state.vocabList,
          verblist: action.payload
        }
      };

    case VOCAB_RESET:
      return {
        ...state,
        vocabList: "",
        id: "",
        vocabRedirect: false
      };

    case VOCAB_SUBMISSION_STATUS:
      return {
        ...state,
        submitted: action.payload
      };
    case VOCAB_UPDATE_LIST:
      return {
        ...state,
        vocabList: action.payload
      };

    case VOCAB_UPDATE_MODIFIERLIST:
      return {
        ...state,
        vocabList: {
          ...state.vocabList,
          modifierlist: [...state.vocabList.modifierlist, action.payload]
        }
      };

    case VOCAB_UPDATE_NOUNLIST:
      return {
        ...state,
        vocabList: {
          ...state.vocabList,
          nounlist: [...state.vocabList.nounlist, action.payload]
        }
      };

    case VOCAB_UPDATE_REDIRECT:
      return {
        ...state,
        vocabRedirect: action.payload
      };

    case VOCAB_UPDATE_VERBLIST:
      return {
        ...state,
        vocabList: {
          ...state.vocabList,
          verblist: [...state.vocabList.verblist, action.payload]
        }
      };
    default:
      return state;
  }
}
