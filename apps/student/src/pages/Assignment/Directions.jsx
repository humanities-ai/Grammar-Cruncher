import React, { Component } from "react";
import { connect } from "react-redux";
import PageTemplate from "../../components/PageTemplate";
import DataList from "../../components/DataList";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { updateBackButton } from "../../actions/pages/assignmentActions";
import { withRouter } from "react-router-dom";
import ConstructSentence from "./ConstructSentence";

class Directions extends Component {
  state = { showComponent: false };

  render() {
    if (this.state.showComponent) {
      return <ConstructSentence />;
    }

    const { assignment, positions, gradeType } = this.props;
    const isVocab = assignment && assignment.type === "vocab list";

    return (
      <PageTemplate title="Directions">
        <div className="flex nowrap space-between">
          <h2>Directions:</h2>
          <button
            className="primary-btn bold--md"
            onClick={() => this.setState({ showComponent: true })}
          >
            Next
            <FontAwesomeIcon className="ml-10" icon="arrow-right" />
          </button>
        </div>

        <div>{assignment && assignment.directions}</div>

        <h2 className="mt-25">Positions:</h2>
        <DataList list={positions} />

        <article>
          <h2 className="mt-25">How to use:</h2>

          <h3>Building Your Sentence:</h3>
          <ol>
            <li>
              {isVocab ? (
                "Words are organized into three baskets: Wer (Who — nouns), Was (What — verbs), and a Grab Bag (Wann / Wo / Warum / Wie — modifiers and phrases)."
              ) : (
                "Words from the assignment are shown in the Words basket at the bottom of the screen."
              )}
            </li>
            <li>
              Click any word to see its grammatical forms in the{" "}
              <strong>Word Info</strong> panel on the left.
            </li>
            <li>
              Place a word in a numbered position slot in the{" "}
              <strong>Sentence Building Field</strong> with the keyboard: select
              the word in a basket, then press Enter or Space on that
              position&apos;s <strong>Place</strong> button. With a mouse or
              touch, drag the word from the basket onto the slot instead. You
              can add multiple words to the same slot.
            </li>
            <li>
              Click a word chip inside a slot to edit its text, or click the{" "}
              <FontAwesomeIcon icon="times" /> to remove it. Use the clear
              button on a slot to remove all words from that slot.
            </li>
          </ol>

          <h3>Translation and Examples:</h3>
          <ul>
            <li>
              A translation of your current sentence appears automatically below
              the position slots.
            </li>
            <li>
              Example sentences appear below the translation as you build.
            </li>
          </ul>

          {gradeType === "assessment" && (
            <>
              <h3>Exporting Your Work:</h3>
              <ul>
                <li>
                  When finished, click the <strong>Export</strong> (
                  <FontAwesomeIcon icon="file-export" />) button in the top bar
                  to download your work.
                </li>
              </ul>
            </>
          )}

          {gradeType === "practice" && (
            <>
              <h3>Copying Your Sentence:</h3>
              <ul>
                <li>
                  Click the clipboard icon (<FontAwesomeIcon icon="clipboard" />
                  ) in the top bar to copy your sentence.
                </li>
              </ul>
            </>
          )}

          <h3>Sentence Log:</h3>
          <ul>
            <li>
              The <strong>Sentence Log</strong> on the right records sentences
              you have copied, so you can compare different versions.
            </li>
          </ul>
        </article>

        <div className="flex flex-end">
          <button
            className="primary-btn bold--md"
            onClick={() => this.setState({ showComponent: true })}
          >
            Next
            <FontAwesomeIcon className="ml-10" icon="arrow-right" />
          </button>
        </div>
      </PageTemplate>
    );
  }
}

const mapStateToProps = (state) => ({
  assignment: state.get.assignment,
  positions: state.assignment.positionsObj,
  gradeType: state.get.assignment.grade,
});

const mapDispatchToProps = (dispatch) => ({
  updateBackButton: (value) => dispatch(updateBackButton(value)),
});

export default withRouter(
  connect(mapStateToProps, mapDispatchToProps)(Directions)
);
