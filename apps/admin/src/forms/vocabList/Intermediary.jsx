import React, { Component } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PropTypes from "prop-types";

class Intermediary extends Component {
  componentDidMount() {
    document.getElementById("intermediary").focus();
  }

  render() {
    return (
      <div className="flex center-align column">
        <FontAwesomeIcon className="color-green-40" icon="check" size="6x" />
        <h2 id="intermediary" className="bold--md mt-25" tabIndex="-1">
          Vocab list has been created!
        </h2>
        <div className="bold--md">
          Next, we'll add vocabulary words to this list
        </div>
        <button
          type="button"
          className="primary-btn bold--md mt-50"
          onClick={this.props.controlBtn}
        >
          Continue
          <FontAwesomeIcon className="ml-15" icon="arrow-right" />
        </button>
      </div>
    );
  }
}

Intermediary.propTypes = {
  controlBtn: PropTypes.func.isRequired
};

export default Intermediary;
