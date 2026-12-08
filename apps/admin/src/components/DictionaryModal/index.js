import React, { Component } from "react";
import { connect } from "react-redux";
import { getAllWords } from "../../actions/HTTP-requests/getActions";
import {
  closeDictionaryModal,
  dictionaryModalReset,
  updatedSelectedWord
} from "../../actions/components/dictionaryModalActions";
import ReactModal from "react-modal";
import PropTypes from "prop-types";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import DictionaryView from "./DictionaryView";
import WordView from "./WordView";

ReactModal.setAppElement(document.getElementById("root"));

class DictionaryModal extends Component {
  componentDidMount() {
    this.props.getAllWords();
  }

  componentDidUpdate(prevProps) {
    const { searchValue, searchMatch, updatedSelectedWord } = this.props;
    if (searchMatch) {
      updatedSelectedWord(searchValue);
    }
  }

  render() {
    const {
      controlCloseDictionaryModal,
      dictionaryModalIsOpen,
      dictionaryModalReset,
      selectedWord
    } = this.props;

    return (
      <ReactModal
        closeTimeoutMS={150}
        overlayClassName="ReactModal__Overlay"
        className="ReactModal__Content ReactModal__dictionary-content"
        isOpen={dictionaryModalIsOpen}
        onRequestClose={controlCloseDictionaryModal}
        contentLabel="choose word from dictionary"
      >
        <div className="flex space-between mb-25">
          {!selectedWord ? (
            <div className="bold--lg">Select a word to add</div>
          ) : (
            <button
              type="button"
              className="bold--md link-btn--light mb-25"
              onClick={dictionaryModalReset}
            >
              <FontAwesomeIcon icon="arrow-left" /> Back to Dictionary
            </button>
          )}
          <button
            type="button"
            aria-label="Close dictionary"
            className="ReactModal__close-btn"
            onClick={controlCloseDictionaryModal}
          >
            <FontAwesomeIcon icon="times" size="lg" />
          </button>
        </div>

        {selectedWord ? <WordView /> : <DictionaryView />}
      </ReactModal>
    );
  }
}

const mapStateToProps = state => ({
  matchedObj: state.dictionaryModal.matchedObj,
  searchMatch: state.dictionaryModal.searchMatch,
  searchValue: state.dictionaryModal.searchValue,
  selectedWord: state.dictionaryModal.selectedWord
});

const mapDispatchToProps = dispatch => ({
  closeDictionaryModal: () => dispatch(closeDictionaryModal()),
  dictionaryModalReset: () => dispatch(dictionaryModalReset()),
  getAllWords: () => dispatch(getAllWords()),
  updatedSelectedWord: value => dispatch(updatedSelectedWord(value))
});

DictionaryModal.propTypes = {
  controlCloseDictionaryModal: PropTypes.func.isRequired,
  dictionaryModalIsOpen: PropTypes.bool.isRequired
};

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(DictionaryModal);
