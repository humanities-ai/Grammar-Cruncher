import React, { Component } from "react";
import { connect } from "react-redux";
import { resetDictionaryForm } from "../../actions/forms/dictionaryActions";
import { submitWord } from "../../actions/HTTP-requests/postActions";
import { Redirect, withRouter } from "react-router-dom";
import FormContainer from "../../components/FormContainer";
import PropTypes from "prop-types";
// COMPONENTS
import Article from "./Article";
import Modifier from "./Modifier";
import Noun from "./Noun";
import Preposition from "./Preposition";
import Pronoun from "./Pronoun";
import Shared from "./Shared";
import Verb from "./Verb";

class WordForm extends Component {
  state = { step: 0 };

  componentWillUnmount() {
    this.props.resetDictionaryForm();
  }

  handleStepChange = value => this.setState({ step: value });

  handleSubmit = e => {
    e.preventDefault();
    const { POSSelection, submitWord, shared, type } = this.props;
    const posInfo = this.props[POSSelection[0].toLowerCase()];
    const posID = this.props.shared.id;

    submitWord({
      shared,
      posID,
      posInfo,
      originalPOS: this.props.originalPOS,
      submissionType: type.toLowerCase()
    });
  };

  // Determines what page to render
  renderStep = () => {
    switch (this.state.step) {
      case 0:
        return <Shared />;
      case 1:
        return this.handlePOS();
      default:
        return;
    }
  };

  // Determines what part of speech to render
  handlePOS = () => {
    switch (this.props.POSSelection[0]) {
      case "Article":
        return <Article />;
      case "Modifier":
        return <Modifier />;
      case "Noun":
        return <Noun />;
      case "Pronoun":
        return <Pronoun />;
      case "Preposition":
        return <Preposition />;
      case "Verb":
        return <Verb />;
      default:
        return;
    }
  };

  render() {
    if (this.props.submitted) {
      if (this.props.type.toLowerCase() === "add") {
        return <Redirect to="/admin/dictionary" />;
      }
      if (this.props.type.toLowerCase() === "edit") {
        return (
          <Redirect
            to={{
              pathname: `/admin/dictionary/view/${encodeURIComponent(
                this.props.shared.spelling
              )}`,
              state: { spelling: this.props.shared.spelling }
            }}
          />
        );
      }
    }
    return (
      <FormContainer
        id="addWord"
        onSubmit={this.handleSubmit}
        step={this.state.step}
        finalStep={this.state.step === 1 ? true : false}
        controlStepChange={this.handleStepChange}
        multiPage={true}
      >
        {this.renderStep()}
      </FormContainer>
    );
  }
}

WordForm.propTypes = {
  type: PropTypes.oneOf(["add", "edit"]).isRequired,
  originalPOS: PropTypes.string
};

const mapStateToProps = state => ({
  article: state.dictionaryForm.article,
  modifier: state.dictionaryForm.modifier,
  noun: state.dictionaryForm.noun,
  POSSelection: state.dictionaryForm.shared.POSSelection,
  pronoun: state.dictionaryForm.pronoun,
  preposition: state.dictionaryForm.preposition,
  verb: state.dictionaryForm.verb,
  shared: state.dictionaryForm.shared,
  submitted: state.dictionaryForm.submitted
});

const mapDispatchToProps = dispatch => ({
  resetDictionaryForm: () => dispatch(resetDictionaryForm()),
  submitWord: value => dispatch(submitWord(value))
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(WordForm)
);
