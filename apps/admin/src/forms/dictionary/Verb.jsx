import React, { Component } from "react";
import { connect } from "react-redux";
import {
  verbUpdateAuxiliarySelection,
  verbUpdateSimplePastSingularFirst,
  verbUpdateSimplePastSingularSecond,
  verbUpdateSimplePastSingularThird,
  verbUpdateSimplePastPluralFirst,
  verbUpdateSimplePastPluralSecond,
  verbUpdateSimplePastPluralThird,
  verbUpdatePerfectHelperSelection,
  verbUpdatePerfectSpelling,
  verbUpdatePresentSingularFirst,
  verbUpdatePresentSingularSecond,
  verbUpdatePresentSingularThird,
  verbUpdatePresentPluralFirst,
  verbUpdatePresentPluralSecond,
  verbUpdatePresentPluralThird
} from "../../actions/forms/dictionaryActions";
import RadioInput from "../../components/RadioInput";
import SingleInput from "../../components/SingleInput";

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

        <fieldset className="inset mt-50">
          <legend className="legend--alt bold--lg">Present Singular</legend>

          <SingleInput
            content={this.props.present.singular.first}
            controlChange={event =>
              this.props.verbUpdatePresentSingularFirst(event.target.value)
            }
            inputType="text"
            label="1st:"
            lang="de"
            maxLength="120"
            name="presentSingularfirst"
            required={true}
          />

          <SingleInput
            content={this.props.present.singular.second}
            controlChange={event =>
              this.props.verbUpdatePresentSingularSecond(event.target.value)
            }
            inputType="text"
            label="2nd:"
            lang="de"
            maxLength="120"
            name="presentSingularSecond"
            required={true}
          />

          <SingleInput
            content={this.props.present.singular.third}
            controlChange={event =>
              this.props.verbUpdatePresentSingularThird(event.target.value)
            }
            inputType="text"
            label="3rd:"
            lang="de"
            maxLength="120"
            name="presentSingularThird"
            required={true}
          />
        </fieldset>
        <fieldset className="inset mt-50">
          <legend className="legend--alt bold--lg">Present Plural</legend>

          <SingleInput
            content={this.props.present.plural.first}
            controlChange={event =>
              this.props.verbUpdatePresentPluralFirst(event.target.value)
            }
            inputType="text"
            label="1st:"
            lang="de"
            maxLength="120"
            name="presentPluralfirst"
            required={true}
          />

          <SingleInput
            content={this.props.present.plural.second}
            controlChange={event =>
              this.props.verbUpdatePresentPluralSecond(event.target.value)
            }
            inputType="text"
            label="2nd:"
            lang="de"
            maxLength="120"
            name="presentPluralSecond"
            required={true}
          />

          <SingleInput
            content={this.props.present.plural.third}
            controlChange={event =>
              this.props.verbUpdatePresentPluralThird(event.target.value)
            }
            inputType="text"
            label="3rd:"
            lang="de"
            maxLength="120"
            name="presentPluralThird"
            required={true}
          />
        </fieldset>
        <fieldset className="inset mt-50">
          <legend className="legend--alt bold--lg">Simple Past Singular</legend>

          <SingleInput
            content={this.props.simplePast.singular.first}
            controlChange={event =>
              this.props.verbUpdateSimplePastSingularFirst(event.target.value)
            }
            inputType="text"
            label="1st:"
            lang="de"
            maxLength="120"
            name="simplePastSingularFirst"
            required={true}
          />

          <SingleInput
            content={this.props.simplePast.singular.second}
            controlChange={event =>
              this.props.verbUpdateSimplePastSingularSecond(event.target.value)
            }
            inputType="text"
            label="2nd:"
            lang="de"
            maxLength="120"
            name="simplePastSingularSecond"
            required={true}
          />

          <SingleInput
            content={this.props.simplePast.singular.third}
            controlChange={event =>
              this.props.verbUpdateSimplePastSingularThird(event.target.value)
            }
            inputType="text"
            label="3rd:"
            lang="de"
            maxLength="120"
            name="simplePastSingularThird"
            required={true}
          />
        </fieldset>
        <fieldset className="inset mt-50">
          <legend className="legend--alt bold--lg">Simple Past Plural</legend>

          <SingleInput
            content={this.props.simplePast.plural.first}
            controlChange={event =>
              this.props.verbUpdateSimplePastPluralFirst(event.target.value)
            }
            inputType="text"
            label="1st:"
            lang="de"
            maxLength="120"
            name="simplePastPluralFirst"
            required={true}
          />

          <SingleInput
            content={this.props.simplePast.plural.second}
            controlChange={event =>
              this.props.verbUpdateSimplePastPluralSecond(event.target.value)
            }
            inputType="text"
            label="2nd:"
            lang="de"
            maxLength="120"
            name="simplePastPluralSecond"
            required={true}
          />

          <SingleInput
            content={this.props.simplePast.plural.third}
            controlChange={event =>
              this.props.verbUpdateSimplePastPluralThird(event.target.value)
            }
            inputType="text"
            label="3rd:"
            lang="de"
            maxLength="120"
            name="simplePastPluralThird"
            required={true}
          />
        </fieldset>
        <fieldset className="inset mt-50">
          <legend className="legend--alt bold--lg">Perfect</legend>

          <RadioInput
            altFieldset={true}
            controlChange={value =>
              this.props.verbUpdatePerfectHelperSelection(value)
            }
            legend="Helper:"
            name="helperSelection"
            options={this.props.perfect.helperOptions}
            required={true}
            selectedOptions={this.props.perfect.helperSelection}
          />

          <SingleInput
            content={this.props.perfect.spelling}
            controlChange={event =>
              this.props.verbUpdatePerfectSpelling(event.target.value)
            }
            inputType="text"
            label="Participle:"
            lang="de"
            maxLength="120"
            name="participle"
            required={true}
          />
        </fieldset>
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  auxiliary: state.dictionaryForm.verb.auxiliary,
  auxiliarySelection: state.dictionaryForm.verb.auxiliarySelection,
  present: state.dictionaryForm.verb.present,
  simplePast: state.dictionaryForm.verb.simplePast,
  perfect: state.dictionaryForm.verb.perfect
});

const mapDispatchToProps = dispatch => ({
  verbUpdateAuxiliarySelection: value =>
    dispatch(verbUpdateAuxiliarySelection(value)),
  verbUpdateSimplePastSingularFirst: value =>
    dispatch(verbUpdateSimplePastSingularFirst(value)),
  verbUpdateSimplePastSingularSecond: value =>
    dispatch(verbUpdateSimplePastSingularSecond(value)),
  verbUpdateSimplePastSingularThird: value =>
    dispatch(verbUpdateSimplePastSingularThird(value)),
  verbUpdateSimplePastPluralFirst: value =>
    dispatch(verbUpdateSimplePastPluralFirst(value)),
  verbUpdateSimplePastPluralSecond: value =>
    dispatch(verbUpdateSimplePastPluralSecond(value)),
  verbUpdateSimplePastPluralThird: value =>
    dispatch(verbUpdateSimplePastPluralThird(value)),
  verbUpdatePerfectHelperSelection: value =>
    dispatch(verbUpdatePerfectHelperSelection(value)),
  verbUpdatePerfectSpelling: value =>
    dispatch(verbUpdatePerfectSpelling(value)),
  verbUpdatePresentSingularFirst: value =>
    dispatch(verbUpdatePresentSingularFirst(value)),
  verbUpdatePresentSingularSecond: value =>
    dispatch(verbUpdatePresentSingularSecond(value)),
  verbUpdatePresentSingularThird: value =>
    dispatch(verbUpdatePresentSingularThird(value)),
  verbUpdatePresentPluralFirst: value =>
    dispatch(verbUpdatePresentPluralFirst(value)),
  verbUpdatePresentPluralSecond: value =>
    dispatch(verbUpdatePresentPluralSecond(value)),
  verbUpdatePresentPluralThird: value =>
    dispatch(verbUpdatePresentPluralThird(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Verb);
