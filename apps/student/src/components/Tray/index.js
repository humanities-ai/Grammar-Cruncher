import React, { Component } from "react";
import { connect } from "react-redux";
import {
  updateBottomGrid,
  updateDeleteGrid,
  updateTrayToggle
} from "../../actions/components/trayActions";
import { updateSentence } from "../../actions/pages/assignmentActions";
import {
  disableBodyScroll,
  enableBodyScroll,
  clearAllBodyScrollLocks
} from "body-scroll-lock";
import DeleteContainer from "../DragAndDrop/DeleteContainer";
import Containers from "./Containers";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

class Tray extends Component {
  sentenceTray = React.createRef();
  sentenceDisplay = React.createRef();
  body = null;

  state = { copyBTNClicked: false };

  componentDidMount() {
    this.body = document.getElementsByTagName("body");
  }

  componentWillUnmount() {
    clearAllBodyScrollLocks();
  }

  componentDidUpdate() {
    const displayedSentence = this.sentenceTray.current;
    if (displayedSentence) {
      displayedSentence.style.height = `${displayedSentence.scrollHeight}px`;
    }
  }

  handleToggle = () => {
    const { updateTrayToggle, toggle } = this.props;
    toggle ? enableBodyScroll(this.body) : disableBodyScroll(this.body);
    return updateTrayToggle(!toggle);
  };

  handleRenderSentence = () => {
    const { positions, sentence } = this.props;
    let result = "";
    positions.forEach(item => {
      if (item.num in sentence) {
        return sentence[item.num].text.map(item => {
          if (item === "." || item === ",") {
            return (result += item);
          }
          result += " " + item;
        });
      }
    });

    return result;
  };

  handleDeleteAll = () => {
    const { bottomGrid } = this.props;
    for (let i = 0; i < bottomGrid.length; i++) {
      const length = bottomGrid[i]._items.length - 1;
      // If grid does not contain added objects then exit iteration
      if (length === 0) continue;

      const { sentence, updateSentence } = this.props;
      const lastItem = bottomGrid[i]._items[length]._element.innerText;
      const gridID = bottomGrid[i]._id;
      const arr = [];
      let sentenceID;

      for (let j = 0; j < length; j++) {
        arr.push(bottomGrid[i]._items[j]);
      }

      // find sentence id for current bottomGrid item
      for (let item in sentence) {
        if (sentence[item].id === gridID) {
          sentenceID = item;
          break;
        }
      }

      updateSentence(sentenceID, [lastItem], gridID);
      bottomGrid[i].remove(arr, { removeElements: true });
    }
  };

  handleCopyToClipboard = () => {
    const textArea = document.createElement("textarea");
    textArea.value = this.sentenceDisplay.current.innerText;
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    document.execCommand("copy");
    document.body.removeChild(textArea);

    this.setState(
      {
        copyBTNClicked: true
      },
      () => {
        setTimeout(() => this.setState({ copyBTNClicked: false }), 700);
      }
    );
  };

  render() {
    const sentence = this.handleRenderSentence();

    return (
      <section className="tray">
        <button
          className="tray__toggle-btn bold--md"
          onClick={this.handleToggle}
        >
          <FontAwesomeIcon
            className="tray__toggle-icon"
            icon={this.props.toggle ? "chevron-up" : "chevron-down"}
            size="1x"
          />
          {this.props.toggle ? "Language Set" : "Your Positions"}
        </button>

        <article
          id="tray-body"
          className={`tray__body ${this.props.toggle && "tray__body--show"}`}
        >
          <div id="tray-container" className="tray__container">
            <div className="tray__wrapper">
              <div className="position__container--header">
                <p className="tray__sentence-label">Your sentence:</p>
                <button
                  className="filter-btn--applied-clear-all bold--sm"
                  onClick={this.handleDeleteAll}
                >
                  <FontAwesomeIcon className="mr-10" icon="times-circle" />
                  Clear All
                </button>
              </div>
              <div className="tray__sentence-container">
                <div
                  ref={this.sentenceDisplay}
                  className="tray__sentence bold--md"
                >
                  {sentence}
                </div>
                <button
                  className={`
                    tray__copy-btn
                    ${this.state.copyBTNClicked ? "tray__copy-btn--active" : ""}
                  `}
                  onClick={this.handleCopyToClipboard}
                >
                  {this.state.copyBTNClicked ? (
                    <FontAwesomeIcon icon="check" />
                  ) : (
                      <FontAwesomeIcon icon="clipboard" />
                    )}
                </button>
              </div>

              <Containers
                controlGrid={this.props.updateBottomGrid}
                deleteGrid={this.props.updateDeleteGrid}
                positions={this.props.positions}
              />
            </div>
          </div>

          <div className="pb-5 pt-15">
            <DeleteContainer
              gridInstance={value => this.props.updateDeleteGrid(value)}
              parentID="tray-body"
            />
          </div>
        </article>
      </section>
    );
  }
}

const mapStateToProps = state => ({
  bottomGrid: state.tray.bottomGrid,
  positions: state.assignment.positionsArr,
  sentence: state.assignment.sentence,
  toggle: state.tray.toggle
});

const mapDispatchToProps = dispatch => ({
  updateBottomGrid: value => dispatch(updateBottomGrid(value)),
  updateDeleteGrid: value => dispatch(updateDeleteGrid(value)),
  updateSentence: (sentenceID, arr, gridID) =>
    dispatch(updateSentence(sentenceID, arr, gridID)),
  updateTrayToggle: value => dispatch(updateTrayToggle(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Tray);
