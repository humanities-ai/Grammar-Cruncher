import React, { Component } from "react";
import { connect } from "react-redux";
import {
  addAssignmentPosition,
  updateAssignmentPositionHelpText,
  updateAssignmentPositionLabels,
  updateAssignmentPositionMapping,
  updateAssignmentPositions,
  updateAssignmentPositionSelectedOption
} from "../../actions/forms/assignmentsActions";
import PositionCard from "../../components/PositionCard";
import { announce } from "../../utils/announcer";

class Positions extends Component {
  componentDidMount() {
    document.getElementById("AssignmentPositionsHeading").focus();
    return this.props.updateAssignmentPositionLabels();
  }

  handleAddPosition = e => {
    e.preventDefault();

    return this.props
      .addAssignmentPosition()
      .then(() => this.props.updateAssignmentPositionLabels());
  };

  handleSelectedOption = (value, index) => {
    return this.props
      .updateAssignmentPositionSelectedOption(value, index)
      .then(() => this.props.updateAssignmentPositionLabels());
  };

  handleHelpText = (value, index) => {
    return this.props.updateAssignmentPositionHelpText(value, index);
  };

  handleMapping = (value, index) => {
    return this.props.updateAssignmentPositionMapping(value, index);
  };

  // Focus follows the moved card: its same move button, or its other one when that one is gone
  // (the first card has no "up", the last no "down"). Then the move is announced.
  afterMove = (to, direction) => {
    const total = this.props.positions.length;
    const same = direction === "up" ? "up" : "down";
    const other = same === "up" ? "down" : "up";
    const gone = same === "up" ? to === 0 : to === total - 1;
    const button = document.getElementById(
      `position-${to}-${gone ? other : same}`
    );

    if (button) {
      button.focus();
    }
    announce(`Moved to position ${to + 1} of ${total}`);
  };

  handleUpBTN = index => {
    if (index === 0) {
      return null;
    }
    const newArr = this.props.positions;
    const item = newArr.splice(index, 1)[0];
    newArr.splice(index - 1, 0, item);

    return this.props
      .updateAssignmentPositions(newArr)
      .then(() => this.props.updateAssignmentPositionLabels())
      .then(() => this.afterMove(index - 1, "up"));
  };

  handleDownBTN = index => {
    if (index === this.props.positions.length - 1) {
      return null;
    }
    const newArr = this.props.positions;
    const item = newArr.splice(index, 1)[0];
    newArr.splice(index + 1, 0, item);

    return this.props
      .updateAssignmentPositions(newArr)
      .then(() => this.props.updateAssignmentPositionLabels())
      .then(() => this.afterMove(index + 1, "down"));
  };

  handleDeleteBTN = index => {
    if (index === 0) {
      return null;
    }
    const newArr = this.props.positions;
    newArr.splice(index, 1);

    return this.props
      .updateAssignmentPositions(newArr)
      .then(() => this.props.updateAssignmentPositionLabels());
  };

  render() {
    const numOfPositions = this.props.positions.length;
    return (
      <div id="AssignmentPositions">
        <h2
          className="bold--lg mb-50"
          id="AssignmentPositionsHeading"
          tabIndex="-1"
        >
          Add Positions: Step 4 of 5
        </h2>
        <section className="inset">
          {this.props.positions.map((item, index) => {
            return (
              <PositionCard
                key={`position-${index}`}
                controlSelectedOption={value =>
                  this.handleSelectedOption(value, index)
                }
                controlTextareaChange={value =>
                  this.handleHelpText(value, index)
                }
                controlMappingChange={value =>
                  this.handleMapping(value, index)
                }
                controlUpBTN={() => this.handleUpBTN(index)}
                controlDownBTN={() => this.handleDownBTN(index)}
                controlDeleteBTN={() => this.handleDeleteBTN(index)}
                itemIndex={index}
                label={item.label}
                lastIndex={numOfPositions - 1 === index}
                mapping={item.mapping || ""}
                selectedOption={item.selectedOption}
                textareaContent={item.helpText}
              />
            );
          })}
          <button
            className="secondary-btn bold--md"
            onClick={this.handleAddPosition}
          >
            Add Position
          </button>
        </section>
      </div>
    );
  }
}

const mapStateToProps = state => ({
  positions: state.assignmentsForm.positions
});

const mapDispatchToProps = dispatch => ({
  addAssignmentPosition: async value => dispatch(addAssignmentPosition(value)),
  updateAssignmentPositionHelpText: (value, index) =>
    dispatch(updateAssignmentPositionHelpText(value, index)),
  updateAssignmentPositionMapping: (value, index) =>
    dispatch(updateAssignmentPositionMapping(value, index)),
  updateAssignmentPositionLabels: () =>
    dispatch(updateAssignmentPositionLabels()),
  updateAssignmentPositions: async value =>
    dispatch(updateAssignmentPositions(value)),
  updateAssignmentPositionSelectedOption: async (value, index) =>
    dispatch(updateAssignmentPositionSelectedOption(value, index))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Positions);
