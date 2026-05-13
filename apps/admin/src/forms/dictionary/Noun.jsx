import React, { Component } from "react";
import { connect } from "react-redux";
import {
  nounUpdateGenderSelection,
  nounUpdateWeakSelection
} from "../../actions/forms/dictionaryActions";
import RadioInput from "../../components/RadioInput";

class Noun extends Component {
  componentDidMount() {
    document.getElementById("nounInfo").focus();
  }

  handleWeakSelection = value => {
    const { weakSelection, nounUpdateWeakSelection } = this.props;

    // If array is empty then add value
    if (!Array.isArray(weakSelection) || !weakSelection.length) {
      return nounUpdateWeakSelection(value);
    }

    // If array in not empty then enter null
    return nounUpdateWeakSelection(null);
  };

  render() {
    return (
      <React.Fragment>
        <p id="nounInfo" className="bold--lg mb-50" tabIndex="-1">
          Noun Info: Step 2 of 2
        </p>

        <input
          checked={typeof this.props.weakSelection !== 'undefined' ? this.props.weakSelection.length : 0}
          id="dictionary-form-weak-noun"
          name="weakNoun"
          onChange={event => this.handleWeakSelection(event.target.value)}
          type="checkbox"
        />
        <label
          htmlFor="dictionary-form-weak-noun"
          className="label--checkbox mb-50"
        >
          {this.props.weakOptions[0]}
        </label>

        <RadioInput
          controlChange={value => this.props.nounUpdateGenderSelection(value)}
          legend="Gender: "
          name="gender"
          options={this.props.genderOptions}
          required={true}
          selectedOptions={this.props.genderSelection}
        />

        <p style={{ fontSize: "1.3rem", color: "#666", marginTop: "0.5rem" }}>
          Grammatical forms are generated on demand by the Rule Engine.
        </p>
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  genderOptions: state.dictionaryForm.noun.genderOptions,
  genderSelection: state.dictionaryForm.noun.genderSelection,
  weakOptions: state.dictionaryForm.noun.weakOptions,
  weakSelection: state.dictionaryForm.noun.weakSelection
});

const mapDispatchToProps = dispatch => ({
  nounUpdateGenderSelection: value =>
    dispatch(nounUpdateGenderSelection(value)),
  nounUpdateWeakSelection: value => dispatch(nounUpdateWeakSelection(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Noun);
