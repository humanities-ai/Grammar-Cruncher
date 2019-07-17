import { combineReducers } from "redux";

import getReducer from "./HTTP-requests/getReducer";
import headerReducer from "./components/headerReducer";
import menuBTNReducer from "./components/menuBTNReducer";

export default combineReducers({
  get: getReducer,
  header: headerReducer,
  menuBTN: menuBTNReducer
});
