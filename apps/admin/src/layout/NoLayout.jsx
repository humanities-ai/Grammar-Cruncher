import React from "react";
import PropTypes from "prop-types";
import Footer from "../components/Footer";

const NoLayout = props => (
  <React.Fragment>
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
