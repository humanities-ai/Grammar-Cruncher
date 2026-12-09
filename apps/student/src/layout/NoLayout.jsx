import React from "react";
import PropTypes from "prop-types";
import Footer from "../components/Footer";

// The skip link reuses the navbar's styling (`nav__skip-link`); its click focuses the main
// landmark, because hash navigation under react-router doesn't move focus.
const skipToMain = (e) => {
  const main = document.getElementById("main");
  if (main) {
    e.preventDefault();
    main.focus();
  }
};

const NoLayout = (props) => (
  <React.Fragment>
    <a className="nav__skip-link" href="#main" onClick={skipToMain}>
      Skip to main content
    </a>
    <main id="main" tabIndex="-1">
      {props.children}
    </main>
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
