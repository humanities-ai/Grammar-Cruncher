import React, { Component } from "react";
import { connect } from "react-redux";
import { verbUpdateAuxiliarySelection } from "../../actions/forms/dictionaryActions";

const PRONOUNS = ["ich", "du", "er/sie/es", "wir", "ihr", "sie/Sie"];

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
        <h2 id="verbInfo" className="bold--lg mb-50" tabIndex="-1">
          Verb Info: Step 2 of 2
        </h2>

        <input
          checked={this.props.auxiliarySelection.length}
          aria-labelledby="dictionary-form-auxiliary-label"
          id="dictionary-form-auxiliary"
          name="auxiliary"
          onChange={event => this.handleAuxiliarySelection(event.target.value)}
          type="checkbox"
        />
        <label
          id="dictionary-form-auxiliary-label"
          htmlFor="dictionary-form-auxiliary"
          className="label--checkbox mb-50"
        >
          {this.props.auxiliary[0]}
        </label>

        {this.props.paradigm && this.props.paradigm.type === "verb" ? (
          <div className="admin-paradigm mt-25">
            <p className="bold--md mb-15">Conjugation — <span lang="de">{this.props.paradigm.lemma}</span></p>
            <table className="admin-paradigm__table">
              <thead>
                <tr>
                  <th>Pronoun</th>
                  <th>Present</th>
                  <th>Simple Past</th>
                </tr>
              </thead>
              <tbody>
                {PRONOUNS.map(pron => (
                  <tr key={pron}>
                    <td className="admin-paradigm__label" lang="de">{pron}</td>
                    <td lang="de">{this.props.paradigm.present && this.props.paradigm.present[pron]}</td>
                    <td lang="de">{this.props.paradigm.simple_past && this.props.paradigm.simple_past[pron]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {this.props.paradigm.partizip_ii && (
              <p className="admin-paradigm__perfekt mt-15">
                Perfekt: <span lang="de">{this.props.paradigm.hilfsverb} + {this.props.paradigm.partizip_ii}</span>
              </p>
            )}
          </div>
        ) : (
          <p style={{ fontSize: "1.3rem", color: "#666", marginTop: "0.5rem" }}>
            Conjugations are generated on demand by the Rule Engine. Click Look Up in step 1 to preview them here.
          </p>
        )}
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  auxiliary: state.dictionaryForm.verb.auxiliary,
  auxiliarySelection: state.dictionaryForm.verb.auxiliarySelection,
  paradigm: state.dictionaryForm.shared.wordLookup.paradigm,
});

const mapDispatchToProps = dispatch => ({
  verbUpdateAuxiliarySelection: value =>
    dispatch(verbUpdateAuxiliarySelection(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Verb);
