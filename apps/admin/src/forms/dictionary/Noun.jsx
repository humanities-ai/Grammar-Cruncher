import React, { Component } from "react";
import { connect } from "react-redux";
import {
  nounUpdateGenderSelection,
  nounUpdateSingularAccusative,
  nounUpdateSingularDative,
  nounUpdateSingularGenitive,
  nounUpdateSingularNominative,
  nounUpdatePluralAccusative,
  nounUpdatePluralDative,
  nounUpdatePluralGenitive,
  nounUpdatePluralNominative,
  nounUpdateWeakSelection
} from "../../actions/forms/dictionaryActions";
import RadioInput from "../../components/RadioInput";
import SingleInput from "../../components/SingleInput";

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

        <fieldset className="inset mt-50">
          <legend className="legend--alt bold--lg">Singular</legend>

          <SingleInput
            content={
              this.props.singular.nominative
                ? this.props.singular.nominative
                : ""
            }
            controlChange={event =>
              this.props.nounUpdateSingularNominative(event.target.value)
            }
            inputType="text"
            label="Nominative:"
            lang="de"
            maxLength="120"
            name="singularNominative"
          />

          <SingleInput
            content={
              this.props.singular.dative ? this.props.singular.dative : ""
            }
            controlChange={event =>
              this.props.nounUpdateSingularDative(event.target.value)
            }
            inputType="text"
            label="Dative:"
            lang="de"
            maxLength="120"
            name="singularDative"
          />

          <SingleInput
            content={
              this.props.singular.genitive ? this.props.singular.genitive : ""
            }
            controlChange={event =>
              this.props.nounUpdateSingularGenitive(event.target.value)
            }
            inputType="text"
            label="Genitive:"
            lang="de"
            maxLength="120"
            name="singularGenitive"
          />

          <SingleInput
            content={
              this.props.singular.accusative
                ? this.props.singular.accusative
                : ""
            }
            controlChange={event =>
              this.props.nounUpdateSingularAccusative(event.target.value)
            }
            inputType="text"
            label="Accusative:"
            lang="de"
            name="singularAccusative"
            maxLength="120"
          />
        </fieldset>
        <fieldset className="inset mt-50">
          <legend className="legend--alt bold--lg">Plural</legend>

          <SingleInput
            content={
              this.props.plural.nominative ? this.props.plural.nominative : ""
            }
            controlChange={event =>
              this.props.nounUpdatePluralNominative(event.target.value)
            }
            inputType="text"
            label="Nominative:"
            lang="de"
            maxLength="120"
            name="pluralNominative"
          />

          <SingleInput
            content={this.props.plural.dative ? this.props.plural.dative : ""}
            controlChange={event =>
              this.props.nounUpdatePluralDative(event.target.value)
            }
            inputType="text"
            label="Dative:"
            lang="de"
            maxLength="120"
            name="pluralDative"
          />

          <SingleInput
            content={
              this.props.plural.genitive ? this.props.plural.genitive : ""
            }
            controlChange={event =>
              this.props.nounUpdatePluralGenitive(event.target.value)
            }
            inputType="text"
            label="Genitive:"
            lang="de"
            maxLength="120"
            name="pluralGenitive"
          />

          <SingleInput
            content={
              this.props.plural.accusative ? this.props.plural.accusative : ""
            }
            controlChange={event =>
              this.props.nounUpdatePluralAccusative(event.target.value)
            }
            inputType="text"
            label="Accusative:"
            lang="de"
            maxLength="120"
            name="pluralAccusative"
          />
        </fieldset>
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  genderOptions: state.dictionaryForm.noun.genderOptions,
  genderSelection: state.dictionaryForm.noun.genderSelection,
  singular: state.dictionaryForm.noun.singular,
  plural: state.dictionaryForm.noun.plural,
  weakOptions: state.dictionaryForm.noun.weakOptions,
  weakSelection: state.dictionaryForm.noun.weakSelection
});

const mapDispatchToProps = dispatch => ({
  nounUpdateGenderSelection: value =>
    dispatch(nounUpdateGenderSelection(value)),
  nounUpdateSingularAccusative: value =>
    dispatch(nounUpdateSingularAccusative(value)),
  nounUpdateSingularDative: value => dispatch(nounUpdateSingularDative(value)),
  nounUpdateSingularGenitive: value =>
    dispatch(nounUpdateSingularGenitive(value)),
  nounUpdateSingularNominative: value =>
    dispatch(nounUpdateSingularNominative(value)),
  nounUpdatePluralAccusative: value =>
    dispatch(nounUpdatePluralAccusative(value)),
  nounUpdatePluralDative: value => dispatch(nounUpdatePluralDative(value)),
  nounUpdatePluralGenitive: value => dispatch(nounUpdatePluralGenitive(value)),
  nounUpdatePluralNominative: value =>
    dispatch(nounUpdatePluralNominative(value)),
  nounUpdateWeakSelection: value => dispatch(nounUpdateWeakSelection(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Noun);
