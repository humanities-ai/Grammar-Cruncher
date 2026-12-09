// REACT AND REDUX
import React, { Component } from "react";
import { connect } from "react-redux";
import {
  pronounUpdateCaseSelecton,
  pronounUpdateGenderSelection,
  pronounUpdateNumberSelection,
  pronounUpdatePersonSelection,
  pronounUpdateReflexiveSelection
} from "../../actions/forms/dictionaryActions";
import RadioInput from "../../components/RadioInput";

class Pronoun extends Component {
  componentDidMount() {
    document.getElementById("pronounInfo").focus();
  }

  handleReflexiveSelection = value => {
    const { reflexiveSelection, pronounUpdateReflexiveSelection } = this.props;

    // If array is empty, add value
    if (!Array.isArray(reflexiveSelection) || !reflexiveSelection.length) {
      return pronounUpdateReflexiveSelection(value);
    }

    // If array is not empty, enter null
    return pronounUpdateReflexiveSelection(null);
  };

  render() {
    return (
      <React.Fragment>
        <h2 id="pronounInfo" className="bold--lg mb-50" tabIndex="-1">
          Pronoun Info: Step 2 of 2
        </h2>

        <input
          checked={this.props.reflexiveSelection.length}
          aria-labelledby="dictionary-form-reflexive-label"
          id="dictionary-form-reflexive"
          name="reflexive"
          onChange={event => this.handleReflexiveSelection(event.target.value)}
          type="checkbox"
        />
        <label
          id="dictionary-form-reflexive-label"
          htmlFor="dictionary-form-reflexive"
          className="label--checkbox mb-50"
        >
          {this.props.reflexive[0]}
        </label>

        <RadioInput
          controlChange={value =>
            this.props.pronounUpdateGenderSelection(value)
          }
          legend="Gender:"
          name="gender"
          options={this.props.genderOptions}
          required={true}
          selectedOptions={this.props.genderSelection}
        />

        <RadioInput
          controlChange={value =>
            this.props.pronounUpdatePersonSelection(value)
          }
          legend="Person:"
          name="person"
          options={this.props.personOptions}
          required={true}
          selectedOptions={this.props.personSelection}
        />

        <RadioInput
          controlChange={value =>
            this.props.pronounUpdateNumberSelection(value)
          }
          legend="Number:"
          name="number"
          options={this.props.numberOptions}
          required={true}
          selectedOptions={this.props.numberSelection}
        />

        <RadioInput
          controlChange={value => this.props.pronounUpdateCaseSelecton(value)}
          legend="Case:"
          name="case"
          options={this.props.caseOptions}
          required={true}
          selectedOptions={this.props.caseSelection}
        />
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  caseOptions: state.dictionaryForm.pronoun.caseOptions,
  caseSelection: state.dictionaryForm.pronoun.caseSelection,
  genderOptions: state.dictionaryForm.pronoun.genderOptions,
  genderSelection: state.dictionaryForm.pronoun.genderSelection,
  numberOptions: state.dictionaryForm.pronoun.numberOptions,
  numberSelection: state.dictionaryForm.pronoun.numberSelection,
  personOptions: state.dictionaryForm.pronoun.personOptions,
  personSelection: state.dictionaryForm.pronoun.personSelection,
  reflexive: state.dictionaryForm.pronoun.reflexive,
  reflexiveSelection: state.dictionaryForm.pronoun.reflexiveSelection
});

const mapDispatchToProps = dispatch => ({
  pronounUpdateCaseSelecton: value =>
    dispatch(pronounUpdateCaseSelecton(value)),
  pronounUpdateGenderSelection: value =>
    dispatch(pronounUpdateGenderSelection(value)),
  pronounUpdateNumberSelection: value =>
    dispatch(pronounUpdateNumberSelection(value)),
  pronounUpdatePersonSelection: value =>
    dispatch(pronounUpdatePersonSelection(value)),
  pronounUpdateReflexiveSelection: value =>
    dispatch(pronounUpdateReflexiveSelection(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Pronoun);
