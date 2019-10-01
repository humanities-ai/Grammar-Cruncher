import React, { Component } from "react";
import { connect } from "react-redux";
import {
  updateRenderTray,
  resetTray
} from "../../actions/components/trayActions";
import PageTemplate from "../../components/PageTemplate";
import AssignmentTabs from "../../components/AssignmentTabs";
import Passage from "../../components/Passage";
import VocabList from "../../components/VocabList";
import Dictionary from "../../components/Dictionary";

class ConstructSentence extends Component {
  state = { assignmentType: "" };

  componentDidMount() {
    const { assignment, updateRenderTray } = this.props;
    this.setState({
      assignmentType: assignment.type === "vocab list" ? "Vocab" : "Passage"
    });
    updateRenderTray(true);
  }

  render() {
    const { assignmentType } = this.state;
    const { assignment, bottomGrid } = this.props;

    return (
      <PageTemplate title="Language Set">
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

const mapStateToProps = state => ({
  assignment: state.get.assignment,
  bottomGrid: state.tray.bottomGrid,
  assignmentStore: state.assignment
});

const mapDispatchToProps = dispatch => ({
  updateRenderTray: value => dispatch(updateRenderTray(value)),
  resetTray: () => dispatch(resetTray())
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(ConstructSentence);
