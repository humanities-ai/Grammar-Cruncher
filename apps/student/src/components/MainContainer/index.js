import React, { Component } from "react";
import { connect } from "react-redux";
import PropTypes from "prop-types";

class MainContainer extends Component {
  render() {
    return (
      <main id="main-container" className="main">
        <div className="main__container">
          <div className="main__header">
            <h1>{this.props.pageTitle}</h1>
          </div>
          <div className="main__container--body">
            <div className="main__body">{this.props.children}</div>
          </div>
        </div>
      </main>
    );
  }
}

MainContainer.propTypes = {
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.node),
    PropTypes.node
  ]).isRequired
};

const mapStateToProps = state => ({
  pageTitle: state.header.pageTitle
});

export default connect(mapStateToProps)(MainContainer);
