import React from "react";
import PropTypes from "prop-types";

const MainContainer = props => {
  return (
    <main id="main" className="main" tabIndex="-1">
      <div className="main__container container mt-50 mb-100">
        {props.children}
      </div>
    </main>
  );
};

MainContainer.propTypes = {
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.node),
    PropTypes.node
  ]).isRequired
};

export default MainContainer;
