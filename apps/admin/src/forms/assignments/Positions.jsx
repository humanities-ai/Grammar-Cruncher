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

class Positions extends Component {
  componentDidMount() {
    document.getElementById("AssignmentPositions").focus();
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

  handleUpBTN = index => {
    if (index === 1) {
      //return null;
    }
    const newArr = this.props.positions;
    const item = newArr.splice(index, 1)[0];
    newArr.splice(index - 1, 0, item);

    return this.props
      .updateAssignmentPositions(newArr)
      .then(() => this.props.updateAssignmentPositionLabels());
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
      .then(() => this.props.updateAssignmentPositionLabels());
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
        <h2 className="bold--lg mb-50">Add Positions: Step 4 of 5</h2>
        <section className="inset">
          {this.props.positions.map((item, index) => {
            return (
              <PositionCard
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
