import React, { Component } from "react";
import { connect } from "react-redux";
import { getSpecificWord } from "../../actions/HTTP-requests/getActions";
import {
  updateModifierList,
  updateNounList,
  updateVerbList
} from "../../actions/forms/vocabListActions";
import {
  closeDictionaryModal,
  dictionaryModalReset
} from "../../actions/components/dictionaryModalActions";
import uuid from "uuid";
import { capitalizeFirstLetter } from "../../utils/stringUtils";
import Noun from "../PartOfSpeech/Noun";
import Pronoun from "../PartOfSpeech/Pronoun";
import Verb from "../PartOfSpeech/Verb";
import Article from "../PartOfSpeech/Article";
import Modifier from "../PartOfSpeech/Modifier";
import Preposition from "../PartOfSpeech/Preposition";

const POS = ({
  component: Component,
  list,
  pos,
  controlAddWord,
  vocabList
}) => (
  <section className="mb-50">
    <h2 lang="de">{list[0].spelling}</h2>
    <div className="bold--md">
      {`
        ${capitalizeFirstLetter(pos.toLowerCase())} 
        (${list.length} 
        ${list.length === 1 ? "entry" : "entries"})
      `}
    </div>
    {list.map((word, index) => {
      let noMatch;

      switch (pos) {
        case "verb":
          noMatch = vocabList.verblist.every(item => item.posid !== word.id);
          break;
        case "noun":
          noMatch = vocabList.nounlist.every(item => item.posid !== word.id);
          break;
        default:
          noMatch = vocabList.modifierlist.every(item =>
            item.posid === word.id && item.pos === pos ? false : true
          );
      }

      return (
        <Component
          controlAddWord={controlAddWord}
          disabledAddWordBTN={noMatch ? false : true}
          key={uuid() + index}
          index={index}
          {...word}
        />
      );
    })}
  </section>
);

class WordView extends Component {
  componentDidMount() {
    const { getSpecificWord, selectedWord } = this.props;
    return getSpecificWord(selectedWord);
  }

  handleAddWord = (pos, id, spelling) => {
    const {
      closeDictionaryModal,
      dictionaryModalReset,
      updateModifierList,
      updateNounList,
      updateVerbList,
      vocabList
    } = this.props;
    let noMatch;

    switch (pos) {
      case "verb":
        noMatch = vocabList.verblist.every(item => item.posid !== id);
        if (noMatch) {
          updateVerbList({
            posid: id,
            spelling
          });
        }
        break;
      case "noun":
        noMatch = vocabList.nounlist.every(item => item.posid !== id);
        if (noMatch) {
          updateNounList({
            posid: id,
            spelling
          });
        }
        break;
      default:
        noMatch = vocabList.modifierlist.every(item =>
          item.posid === id && item.pos === pos ? false : true
        );
        if (noMatch) {
          updateModifierList({
            posid: id,
            pos,
            spelling
          });
        }
    }
    closeDictionaryModal().then(() => dictionaryModalReset());
  };

  render() {
    const { specificWord, vocabList } = this.props;

    return (
      <div>
        {vocabList && (
          <React.Fragment>
            {specificWord.noun && (
              <POS
                component={Noun}
                list={specificWord.noun}
                pos="noun"
                controlAddWord={this.handleAddWord}
                vocabList={vocabList}
              />
            )}
            {specificWord.pronoun && (
              <POS
                component={Pronoun}
                list={specificWord.pronoun}
                pos="pronoun"
                controlAddWord={this.handleAddWord}
                vocabList={vocabList}
              />
            )}
            {specificWord.verb && (
              <POS
                component={Verb}
                list={specificWord.verb}
                pos="verb"
                controlAddWord={this.handleAddWord}
                vocabList={vocabList}
              />
            )}
            {specificWord.article && (
              <POS
                component={Article}
                list={specificWord.article}
                pos="article"
                controlAddWord={this.handleAddWord}
                vocabList={vocabList}
              />
            )}
            {specificWord.modifier && (
              <POS
                component={Modifier}
                list={specificWord.modifier}
                pos="modifier"
                controlAddWord={this.handleAddWord}
                vocabList={vocabList}
              />
            )}
            {specificWord.preposition && (
              <POS
                component={Preposition}
                list={specificWord.preposition}
                pos="preposition"
                controlAddWord={this.handleAddWord}
                vocabList={vocabList}
              />
            )}
          </React.Fragment>
        )}
      </div>
    );
  }
}

const mapStateToProps = state => ({
  selectedWord: state.dictionaryModal.selectedWord,
  specificWord: state.get.specificWord,
  vocabList: state.vocabListForm.vocabList
});

const mapDispatchToProps = dispatch => ({
  closeDictionaryModal: async () => dispatch(closeDictionaryModal()),
  dictionaryModalReset: () => dispatch(dictionaryModalReset()),
  getSpecificWord: value => dispatch(getSpecificWord(value)),
  updateModifierList: value => dispatch(updateModifierList(value)),
  updateNounList: value => dispatch(updateNounList(value)),
  updateVerbList: value => dispatch(updateVerbList(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(WordView);
