// ############### REACT & REDUX ###############
import React from "react";
import configureStore from "./configureStore";
import PropTypes from "prop-types";
import { Provider } from "react-redux";

// ############### LIBS ###############
import fontAwesomeIcons from "./fontAwesomeIcons";
import { library } from "@fortawesome/fontawesome-svg-core";

// ############### STYLES ###############
import "../styles/main.scss";

library.add(fontAwesomeIcons);

const ReduxWrapper = props => {
  const store = configureStore(props.state);
  return <Provider store={store}>{props.children}</Provider>;
};

ReduxWrapper.propTypes = {
  state: PropTypes.object.isRequired,
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.node),
    PropTypes.node
  ]).isRequired
};

export default ReduxWrapper;
