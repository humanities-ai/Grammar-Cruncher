import React, { Component } from "react";
import { connect } from "react-redux";
import {
  updateRenderTray,
  resetTray,
} from "../../actions/components/trayActions";
import { updateSentence } from "../../actions/pages/assignmentActions";
import PageTemplate from "../../components/PageTemplate";
import AssignmentTabs from "../../components/AssignmentTabs";
import Passage from "../../components/Passage";
import VocabList from "../../components/VocabList";
import Dictionary from "../../components/Dictionary";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

class ConstructSentence extends Component {
  sentenceDisplay = React.createRef();
  copyBTN = React.createRef();
  state = { assignmentType: "", copyBTNClicked: false };

  componentDidMount() {
    const { assignment, updateRenderTray } = this.props;

    this.setState({
      assignmentType: assignment.type === "vocab list" ? "Vocab" : "Passage",
    });
    updateRenderTray(true);
  }

  handleCopyToClipboard = () => {
    const textArea = document.createElement("textarea");
    textArea.value = this.sentenceDisplay.current.innerText;
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    document.execCommand("copy");
    document.body.removeChild(textArea);
    this.copyBTN.current.focus();
    window.scrollTo(0, 0);

    this.setState(
      {
        copyBTNClicked: true,
      },
      () => {
        setTimeout(() => this.setState({ copyBTNClicked: false }), 700);
      }
    );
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

  handleRenderSentence = () => {
    const { positions, sentence } = this.props;
    let result = "";
    positions.forEach((item) => {
      if (item.num in sentence) {
        return sentence[item.num].text.map((item) => {
          if (item === "." || item === ",") {
            return (result += item);
          }
          result += " " + item;
          return result;
        });
      }
    });

    return result;

    // const { positions, sentence } = this.props;
    // let result = "";
    // positions.forEach((item) => {
    //   if (item.num in sentence) {
    //     return sentence[item.num].text.map((item) => {
    //       if (item === "." || item === ",") {
    //         return (result += item + " | ");
    //       }
    //       result += " " + item + " | ";
    //       return result;
    //     });
    //   }
    // });

    // return result;
  };

  handleSubmitAssignment = (sentence) => {
    console.log("Student Sentence: ");
    console.log(sentence);

    // this will give us the course ID from 'route' in state
    // available are: assignmentID, courseID, sectionID
    console.log("Student CourseID: " + this.props.whichCourse);
  };

  render() {
    const { assignmentType } = this.state;
    const { assignment, bottomGrid } = this.props;
    const sentence = this.handleRenderSentence();

    return (
      <PageTemplate title='Language Set'>
        <div className='construct-sentence'>
          <div className='construct-sentence__sentence-overview-container'>
            <p className='construct-sentence__sentence-label'>Your Language:</p>
            <button
              className='filter-btn--applied-clear-all bold--sm'
              style={{ backgroundColor: "#00EB00" }}
              onClick={() => this.handleSubmitAssignment({ sentence })}>
              <FontAwesomeIcon className='mr-10' icon='check-circle' />
              Submit Assignment
            </button>
            <button
              className='filter-btn--applied-clear-all bold--sm'
              onClick={this.handleDeleteAll}>
              <FontAwesomeIcon className='mr-10' icon='times-circle' />
              Clear All
            </button>
          </div>
          <div className='construct-sentence__sentence-container'>
            <div
              ref={this.sentenceDisplay}
              className='construct-sentence__sentence bold--md'>
              {sentence}
            </div>
            <button
              ref={this.copyBTN}
              className={`
            construct-sentence__copy-btn
                    ${
                      this.state.copyBTNClicked
                        ? "construct-sentence__copy-btn--active"
                        : ""
                    }
                  `}
              onClick={this.handleCopyToClipboard}>
              {this.state.copyBTNClicked ? (
                <FontAwesomeIcon icon='check' />
              ) : (
                <FontAwesomeIcon icon='clipboard' />
              )}
            </button>
          </div>
        </div>

        {bottomGrid ? (
          <AssignmentTabs tabHeaders={[assignmentType, "Dictionary"]}>
            <React.Fragment>
              {assignmentType === "Vocab" ? (
                <VocabList bottomGrid={bottomGrid} />
              ) : (
                <Passage bottomGrid={bottomGrid} list={assignment.passage} />
              )}
            </React.Fragment>
            <Dictionary bottomGrid={bottomGrid} />
          </AssignmentTabs>
        ) : (
          <div>Error: unable to load assignment</div>
        )}
      </PageTemplate>
    );
  }
}

const mapStateToProps = (state) => ({
  assignment: state.get.assignment,
  bottomGrid: state.tray.bottomGrid,
  assignmentStore: state.assignment,
  positions: state.assignment.positionsArr,
  sentence: state.assignment.sentence,
  whichCourse: state.route.courseID,
});

const mapDispatchToProps = (dispatch) => ({
  updateRenderTray: (value) => dispatch(updateRenderTray(value)),
  updateSentence: (sentenceID, arr, gridID) =>
    dispatch(updateSentence(sentenceID, arr, gridID)),
  resetTray: () => dispatch(resetTray()),
});

export default connect(mapStateToProps, mapDispatchToProps)(ConstructSentence);
