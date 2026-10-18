import { combineReducers } from "redux";

import alertReducer from "./components/alertReducer";
import assignmentsReducer from "./forms/assignmentsReducer";
import coursesReducer from "./forms/coursesReducer";
import dictionaryModalReducer from "./components/dictionaryModalReducer";
import dictionaryReducer from "./forms/dictionaryReducer";
import getReducer from "./HTTP-requests/getReducer";
import headerReducer from "./components/headerReducer";
import menuBTNReducer from "./components/menuBTNReducer";
import modulesReducer from "./forms/modulesReducer";
import searchFilterReducer from "./components/searchFilterReducer";
import sectionsReducer from "./forms/sectionsReducer";
import vocabListReducer from "./forms/vocabListReducer";

export default combineReducers({
  alert: alertReducer,
  assignmentsForm: assignmentsReducer,
  coursesForm: coursesReducer,
  dictionaryForm: dictionaryReducer,
  dictionaryModal: dictionaryModalReducer,
  get: getReducer,
  header: headerReducer,
  menuBTN: menuBTNReducer,
  modulesForm: modulesReducer,
  searchFilter: searchFilterReducer,
  sectionsForm: sectionsReducer,
  vocabListForm: vocabListReducer
});
