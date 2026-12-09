import React from "react";
import PropTypes from "prop-types";
import Footer from "../components/Footer";
import AlertAnnouncer from "../components/Alert/AlertAnnouncer";

const NoLayout = props => (
  <React.Fragment>
    <AlertAnnouncer />
    {props.children}
    <Footer />
  </React.Fragment>
);

NoLayout.propTypes = {
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.node),
    PropTypes.node
  ]).isRequired
};

export default NoLayout;
