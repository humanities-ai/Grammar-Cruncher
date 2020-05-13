import React, { Component } from "react";
import { connect } from "react-redux";
import PageTemplate from "../../components/PageTemplate";
import DataList from "../../components/DataList";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { updateBackButton } from "../../actions/pages/assignmentActions";
import { withRouter } from "react-router-dom";
import ConstructSentence from "./ConstructSentence";

class Directions extends Component {
  constructor(props) {
    super(props);
    this.state = {
      showComponent: false,
    };
    this._onButtonClick = this._onButtonClick.bind(this);
  }

  _onButtonClick() {
    this.setState({
      showComponent: true,
    });
  }

  render() {
    const assignmentType = {
      VOCAB: "vocab list",
      PASSAGE: "passage",
    };
    if (this.state.showComponent) {
      return <ConstructSentence />;
    }

    return (
      <PageTemplate title='Directions'>
        <h2>Directions:</h2>
        <div>{this.props.assignment.directions}</div>

        <div className='flex flex-end'>
          <button
            className='primary-btn bold--md'
            onClick={this._onButtonClick}>
            Next
            <FontAwesomeIcon className='ml-10' icon='arrow-right' />
          </button>
          {/* {this.state.showComponent ? <ConstructSentence /> : null} */}
        </div>

        <h2 className='mt-25'>Positions:</h2>
        <DataList list={this.props.positions} />
        <article>
          <h2 className='mt-25'>How to use:</h2>
          <h3>Dragging Words:</h3>
          <ol>
            <li>
              {`The ${this.props.assignment.type} tab contains words specific to this assignment`}
            </li>
            <li>
              Each word that has a drag handle next to it ({" "}
              <FontAwesomeIcon
                className='dnd__draggable-icon mr-0'
                icon='grip-vertical'
              />{" "}
              ) can be clicked on or dragged
              <ul>
                <li>
                  Clicking on the word will show its definition and other
                  information
                  {this.props.assignment.type === assignmentType.PASSAGE && (
                    <ul>
                      <li>
                        If the definition is not found for that word then the
                        closest match will be displayed
                      </li>
                    </ul>
                  )}
                </li>
                <li>
                  Dragging the word will automatically reveal the sentence tray
                </li>
              </ul>
            </li>
          </ol>
          <h3>Sentence Tray:</h3>
          <ol>
            <li>
              The sentence tray is where you construct your sentence and can be
              toggled by clicking on the show/hide button near the bottom of the
              screen or by dragging a word
            </li>
            <li>
              After dragging a word into the sentence tray, you can edit it by
              clicking on the word
              <ul>
                <li>
                  Alternatively, you can edit the entire position by clicking on
                  the position number
                </li>
              </ul>
            </li>
            <li>To delete a word, drag it to the trashcan</li>
            <li>
              When finished, click on the clipboard icon ({" "}
              <FontAwesomeIcon icon='clipboard' /> ) to copy your sentence to
              the clipboard
            </li>
          </ol>
          <h3>Accessibility Directions:</h3>
          <ul>
            <li>
              When selecting a word, pressing alt + enter will provide more
              information about that word
            </li>
            <li>
              To drag and drop a word with the keyboard:
              <ol>
                <li>
                  First open the tray and select which position to drop into
                </li>
                <li>
                  Press the enter key, this will place focus at the top of the
                  assignment
                </li>
                <li>
                  Find the word you want to drag and press the enter key, this
                  will copy the word into the position selected
                </li>
              </ol>
            </li>
          </ul>
        </article>
      </PageTemplate>
    );
  }
}

const mapStateToProps = (state) => ({
  assignment: state.get.assignment,
  positions: state.assignment.positionsObj,
});

const mapDispatchToProps = (dispatch) => ({
  updateBackButton: (value) => dispatch(updateBackButton(value)),
});

export default withRouter(
  connect(mapStateToProps, mapDispatchToProps)(Directions)
);
