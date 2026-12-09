import React, { Component } from "react";
import { connect } from "react-redux";
import { capitalizeFirstLetter } from "../../utils/stringUtils";
import { Link, Redirect, withRouter } from "react-router-dom";
import { getSpecificWord } from "../../actions/HTTP-requests/getActions";
import { deleteWord } from "../../actions/HTTP-requests/deleteActions";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import uuid from "uuid";
import PageTemplate from "../../components/PageTemplate";
import ModalDialog from "../../components/ModalDialog";
// VIEWS
import Article from "../../components/PartOfSpeech/Article";
import Modifier from "../../components/PartOfSpeech/Modifier";
import Noun from "../../components/PartOfSpeech/Noun";
import Preposition from "../../components/PartOfSpeech/Preposition";
import Pronoun from "../../components/PartOfSpeech/Pronoun";
import Verb from "../../components/PartOfSpeech/Verb";

const POS = ({ component: Component, list, pos, controlDeletion }) => (
  <section className="mb-50">
    <h2 lang="de">
      {pos === "noun"
        ? capitalizeFirstLetter(list[0].spelling.toLowerCase())
        : list[0].spelling}
    </h2>
    <div className="bold--md">
      {`
        ${capitalizeFirstLetter(pos.toLowerCase())} 
        (${list.length} 
        ${list.length === 1 ? "entry" : "entries"})
      `}
    </div>
    {list.map((item, index) => (
      <Component
        controlDeletion={controlDeletion}
        key={uuid() + index}
        index={index}
        {...item}
      />
    ))}
  </section>
);

class ViewWord extends Component {
  state = {
    deleteEntry: {
      pos: undefined,
      id: null,
      index: null
    },
    toggleMessageModal: false,
    redirect: false
  };

  componentDidMount() {
    const routeState = this.props.location.state;

    if (routeState === undefined || routeState.spelling === undefined) {
      return this.setState({ redirect: true });
    }

    this.props.getSpecificWord(routeState.spelling);
  }

  componentDidUpdate() {
    if (this.props.specificWord.constructor !== Object) {
      this.setState({ redirect: true });
    }
  }

  handleDeleteEntry = (pos, id, index) => {
    return this.setState({
      ...this.state,
      deleteEntry: {
        ...this.state.deleteEntry,
        pos,
        id,
        index
      },
      toggleMessageModal: true
    });
  };

  handleConfirmDeletion = value => {
    if (value === "delete") {
      this.props.deleteWord({
        pos: this.state.deleteEntry.pos,
        id: this.state.deleteEntry.id,
        spelling: this.props.match.params.spelling
      });
    }
    return this.setState({
      ...this.state,
      deleteEntry: {
        ...this.state.deleteEntry,
        pos: undefined,
        index: null
      },
      toggleMessageModal: false
    });
  };

  render() {
    const { specificWord } = this.props;

    if (this.state.redirect) {
      return <Redirect to={`/admin/dictionary`} />;
    }

    return (
      <PageTemplate preventAlertClose={true} title="View Word">
        <Link className="bold--md link-btn--light mb-25" to="/admin/dictionary">
          <FontAwesomeIcon icon="arrow-left" /> Back to Dictionary
        </Link>
        {specificWord.noun && specificWord.noun.length > 0 && (
          <POS
            component={Noun}
            list={specificWord.noun}
            pos="noun"
            controlDeletion={this.handleDeleteEntry}
          />
        )}
        {specificWord.pronoun && specificWord.pronoun.length > 0 && (
          <POS
            component={Pronoun}
            list={specificWord.pronoun}
            pos="pronoun"
            controlDeletion={this.handleDeleteEntry}
          />
        )}
        {specificWord.verb && specificWord.verb.length > 0 && (
          <POS
            component={Verb}
            list={specificWord.verb}
            pos="verb"
            controlDeletion={this.handleDeleteEntry}
          />
        )}
        {specificWord.article && specificWord.article.length > 0 && (
          <POS
            component={Article}
            list={specificWord.article}
            pos="article"
            controlDeletion={this.handleDeleteEntry}
          />
        )}
        {specificWord.modifier && specificWord.modifier.length > 0 && (
          <POS
            component={Modifier}
            list={specificWord.modifier}
            pos="modifier"
            controlDeletion={this.handleDeleteEntry}
          />
        )}
        {specificWord.preposition && specificWord.preposition.length > 0 && (
          <POS
            component={Preposition}
            list={specificWord.preposition}
            pos="preposition"
            controlDeletion={this.handleDeleteEntry}
          />
        )}
        <ModalDialog
          ariaLabel={`
            Delete ${this.state.deleteEntry.pos} 
            entry ${this.state.deleteEntry.index + 1}
          `}
          controlCloseMessageModal={value => this.handleConfirmDeletion(value)}
          message={`
            Delete ${this.state.deleteEntry.pos} 
            entry ${this.state.deleteEntry.index + 1}
          `}
          messageModalIsOpen={this.state.toggleMessageModal}
          type="delete"
        />
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  specificWord: state.get.specificWord
});

const mapDispatchToProps = dispatch => ({
  getSpecificWord: value => dispatch(getSpecificWord(value)),
  deleteWord: value => dispatch(deleteWord(value))
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(ViewWord)
);
