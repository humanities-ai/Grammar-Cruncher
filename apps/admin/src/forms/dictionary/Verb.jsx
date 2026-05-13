import React, { Component } from "react";
import { connect } from "react-redux";
import { verbUpdateAuxiliarySelection } from "../../actions/forms/dictionaryActions";

class Verb extends Component {
  componentDidMount() {
    document.getElementById("verbInfo").focus();
  }

  handleAuxiliarySelection = value => {
    if (
      !Array.isArray(this.props.auxiliarySelection) ||
      !this.props.auxiliarySelection.length
    ) {
      return this.props.verbUpdateAuxiliarySelection(value);
    }

    return this.props.verbUpdateAuxiliarySelection(null);
  };

  render() {
    return (
      <React.Fragment>
        <p id="verbInfo" className="bold--lg mb-50" tabIndex="-1">
          Verb Info: Step 2 of 2
        </p>

        <input
          checked={this.props.auxiliarySelection.length}
          id="dictionary-form-auxiliary"
          name="auxiliary"
          onChange={event => this.handleAuxiliarySelection(event.target.value)}
          type="checkbox"
        />
        <label
          htmlFor="dictionary-form-auxiliary"
          className="label--checkbox mb-50"
        >
          {this.props.auxiliary[0]}
        </label>

        <p style={{ fontSize: "1.3rem", color: "#666", marginTop: "0.5rem" }}>
          Conjugations are generated on demand by the Rule Engine.
        </p>
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  auxiliary: state.dictionaryForm.verb.auxiliary,
  auxiliarySelection: state.dictionaryForm.verb.auxiliarySelection
});

const mapDispatchToProps = dispatch => ({
  verbUpdateAuxiliarySelection: value =>
    dispatch(verbUpdateAuxiliarySelection(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Verb);
