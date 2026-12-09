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
        <h2 id="nounInfo" className="bold--lg mb-50" tabIndex="-1">
          Noun Info: Step 2 of 2
        </h2>

        <input
          checked={typeof this.props.weakSelection !== 'undefined' ? this.props.weakSelection.length : 0}
          aria-labelledby="dictionary-form-weak-noun-label"
          id="dictionary-form-weak-noun"
          name="weakNoun"
          onChange={event => this.handleWeakSelection(event.target.value)}
          type="checkbox"
        />
        <label
          id="dictionary-form-weak-noun-label"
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

        {this.props.paradigm && this.props.paradigm.type === "noun" ? (
          <div className="admin-paradigm mt-25">
            <p className="bold--md mb-15">Declension — <span lang="de">{this.props.paradigm.lemma}</span></p>
            <table className="admin-paradigm__table">
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Singular</th>
                  <th>Plural</th>
                </tr>
              </thead>
              <tbody>
                {["Nominative", "Accusative", "Dative", "Genitive"].map(c => (
                  <tr key={c}>
                    <td className="admin-paradigm__label">{c}</td>
                    <td lang="de">{this.props.paradigm.singular && this.props.paradigm.singular[c]}</td>
                    <td lang="de">{this.props.paradigm.plural && this.props.paradigm.plural[c]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p style={{ fontSize: "1.3rem", color: "#666", marginTop: "0.5rem" }}>
            Grammatical forms are generated on demand by the Rule Engine. Click Look Up in step 1 to preview them here.
          </p>
        )}
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  genderOptions: state.dictionaryForm.noun.genderOptions,
  genderSelection: state.dictionaryForm.noun.genderSelection,
  weakOptions: state.dictionaryForm.noun.weakOptions,
  weakSelection: state.dictionaryForm.noun.weakSelection,
  paradigm: state.dictionaryForm.shared.wordLookup.paradigm,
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
