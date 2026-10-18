import React, { Component } from "react";
import { connect } from "react-redux";
import { Redirect, withRouter } from "react-router-dom";
import {
  articleUpdateAllProps,
  modifierUpdateAllProps,
  nounUpdateAllProps,
  prepositionUpdateAllProps,
  pronounUpdateAllProps,
  sharedUpdateAllSharedEntries,
  verbUpdateAllProps
} from "../../actions/forms/dictionaryActions";
import PageTemplate from "../../components/PageTemplate";
import WordForm from "../../forms/dictionary";
import { constructObj } from "../../utils/objUtils";

class EditWord extends Component {
  state = {
    originalPOS: undefined,
    redirect: false
  };

  componentDidMount() {
    const routeState = this.props.location.state;

    if (routeState === undefined || routeState.spelling === undefined) {
      return this.setState({ redirect: true });
    }

    this.handleSharedEntry();

    switch (routeState.pos) {
      case "Noun":
        return this.handleNounEntry();
      case "Pronoun":
        return this.handlePronounEntry();
      case "Verb":
        return this.handleVerbEntry();
      case "Article":
        return this.handleArticleEntry();
      case "Modifier":
        return this.handleModifierEntry();
      case "Preposition":
        return this.handlePrepositionEntry();
      default:
        return undefined;
    }
  }

  handleSharedEntry = () => {
    const { spelling, pos, definition, links, id } = this.props.location.state;

    return this.setState({ originalPOS: pos }, () =>
      this.props.sharedUpdateAllSharedEntries({
        spelling,
        pos,
        definition,
        links,
        id
      })
    );
  };

  handleNounEntry = () => {
    const { weak, gender, singular, plural } = this.props.location.state;

    this.props.nounUpdateAllProps({
      weak,
      gender,
      singular: constructObj(singular, {
        nominative: "",
        dative: "",
        genitive: "",
        Accusative: ""
      }),
      plural: constructObj(plural, {
        nominative: "",
        dative: "",
        genitive: "",
        Accusative: ""
      })
    });
  };

  handlePronounEntry = () => {
    const {
      gender,
      grammaticalcase,
      person,
      number,
      reflexive
    } = this.props.location.state;

    this.props.pronounUpdateAllProps({
      gender,
      grammaticalcase,
      person,
      number,
      reflexive
    });
  };

  handleVerbEntry = () => {
    const {
      auxiliary,
      present,
      simplePast,
      perfectSpelling,
      helper
    } = this.props.location.state;

    this.props.verbUpdateAllProps({
      auxiliary,
      present,
      simplePast,
      perfectSpelling,
      helper
    });
  };

  handleArticleEntry = () => {
    const {
      gender,
      number,
      grammaticalcase,
      definite,
      interrogative,
      negative,
      person,
      proximity
    } = this.props.location.state;

    this.props.articleUpdateAllProps({
      gender,
      number,
      grammaticalcase,
      interrogative,
      definite,
      negative,
      person,
      proximity
    });
  };

  handleModifierEntry = () => {
    const { tmp } = this.props.location.state;

    this.props.modifierUpdateAllProps({ tmp });
  };

  handlePrepositionEntry = () => {
    const { grammaticalcase } = this.props.location.state;

    this.props.prepositionUpdateAllProps({ grammaticalcase });
  };

  render() {
    if (this.state.redirect) {
      return <Redirect to={`/admin/dictionary`} />;
    }

    return (
      <PageTemplate preventAlertClose={true} title="Edit Word">
        <WordForm type="edit" originalPOS={this.state.originalPOS} />
      </PageTemplate>
    );
  }
}

const mapDispatchToProps = dispatch => ({
  articleUpdateAllProps: value => dispatch(articleUpdateAllProps(value)),
  modifierUpdateAllProps: value => dispatch(modifierUpdateAllProps(value)),
  nounUpdateAllProps: value => dispatch(nounUpdateAllProps(value)),
  prepositionUpdateAllProps: value =>
    dispatch(prepositionUpdateAllProps(value)),
  pronounUpdateAllProps: value => dispatch(pronounUpdateAllProps(value)),
  sharedUpdateAllSharedEntries: value =>
    dispatch(sharedUpdateAllSharedEntries(value)),
  verbUpdateAllProps: value => dispatch(verbUpdateAllProps(value))
});

export default withRouter(
  connect(
    null,
    mapDispatchToProps
  )(EditWord)
);
