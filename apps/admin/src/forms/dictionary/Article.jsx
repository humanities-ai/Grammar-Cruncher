// REACT AND REDUX
import React, { Component } from "react";
import { connect } from "react-redux";
import {
  articleUpdateCaseSelection,
  articleUpdateDefinitenessSelection,
  articleUpdateGenderSelection,
  articleUpdateNegativeSelection,
  articleUpdateNumberSelection
} from "../../actions/forms/dictionaryActions";
// COMPONENTS
import RadioInput from "../../components/RadioInput";

class Article extends Component {
  
  componentDidMount() {
    document.getElementById("articleInfo").focus();
  }

  handleNegativeSelection = value => {
    const {
      negativeSelection,
      articleUpdateNegativeSelection
    } = this.props;

    // If array is empty add value
    if (
      !Array.isArray(negativeSelection) ||
      !negativeSelection.length
    ) {
      return articleUpdateNegativeSelection(value);
    }

    // If array is not empty enter null
    return articleUpdateNegativeSelection(null);
  };

  render() {
    return (
      <React.Fragment>
        <p id="articleInfo" className="bold--lg mb-50" tabIndex="-1">
          Article Info: Step 2 of 2
        </p>
        <input 
          checked={this.props.negativeSelection.length}
          id="dictionary-form-negative"
          name="negative"
          onChange={e => this.handleNegativeSelection(e.target.value)}
          type="checkbox"
        />
        <label
          htmlFor="dictionary-form-negative"
          className="label--checkbox mb-50"
        >
          {this.props.negative[0]}
        </label>

        <RadioInput
          controlChange={value =>
            this.props.articleUpdateCaseSelection(value)
          }
          legend="Case:"
          name="case"
          options={this.props.caseOptions}
          required={true}
          selectedOptions={this.props.caseSelection}
        />

        <RadioInput
          controlChange={value =>
            this.props.articleUpdateNumberSelection(value)
          }
          legend="Number:"
          name="number"
          options={this.props.numberOptions}
          required={true}
          selectedOptions={this.props.numberSelection}
        />

        <RadioInput
          controlChange={value =>
            this.props.articleUpdateGenderSelection(value)
          }
          legend="Gender: "
          name="gender"
          options={this.props.genderOptions}
          required={true}
          selectedOptions={this.props.genderSelection}
        />

        <RadioInput
          controlChange={value =>
            this.props.articleUpdateDefinitenessSelection(value)
          }
          legend="Definiteness:"
          name="definiteness"
          options={this.props.definitenessOptions}
          required={true}
          selectedOptions={this.props.definitenessSelection}
        />
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  caseOptions: state.dictionaryForm.article.caseOptions,
  caseSelection: state.dictionaryForm.article.caseSelection,
  definitenessOptions: state.dictionaryForm.article.definitenessOptions,
  definitenessSelection: state.dictionaryForm.article.definitenessSelection,
  genderOptions: state.dictionaryForm.article.genderOptions,
  genderSelection: state.dictionaryForm.article.genderSelection,
  negative: state.dictionaryForm.article.negative,
  negativeSelection: state.dictionaryForm.article.negativeSelection,
  numberOptions: state.dictionaryForm.article.numberOptions,
  numberSelection: state.dictionaryForm.article.numberSelection
});

const mapDispatchToProps = dispatch => ({
  articleUpdateCaseSelection: value =>
    dispatch(articleUpdateCaseSelection(value)),
  articleUpdateDefinitenessSelection: value =>
    dispatch(articleUpdateDefinitenessSelection(value)),
  articleUpdateGenderSelection: value =>
    dispatch(articleUpdateGenderSelection(value)),
  articleUpdateNegativeSelection: value =>
    dispatch(articleUpdateNegativeSelection(value)),
  articleUpdateNumberSelection: value =>
    dispatch(articleUpdateNumberSelection(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Article);
