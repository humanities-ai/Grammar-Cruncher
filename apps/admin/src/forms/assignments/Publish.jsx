import React, { Component } from "react";
import { connect } from "react-redux";
import {
  updateAssignmentEndDate,
  updateAssignmentPublish,
  updateAssignmentStartDate
} from "../../actions/forms/assignmentsActions";
import DatePicker from "../../components/DatePicker";

class Publish extends Component {
  componentDidMount() {
    document.getElementById("AssignmentPublish").focus();
  }

  handleEndDate = date => this.props.updateAssignmentEndDate(date);

  handlePublish = e => this.props.updateAssignmentPublish(e.target.value);

  handleStartDate = date => this.props.updateAssignmentStartDate(date);

  render() {
    return (
      <div>
        <h2 id="AssignmentPublish" tabIndex="-1" className="bold--lg mb-50">Publish: Step 5 of 5</h2>
        <input
          checked={this.props.publish.length}
          aria-labelledby="assignments-publish-form-label"
          id="assignments-publish-form"
          name="publish"
          onChange={this.handlePublish}
          type="checkbox"
        />
        <label
          id="assignments-publish-form-label"
          htmlFor="assignments-publish-form"
          className="label--checkbox mb-50 bold--md"
        >
          Publish
        </label>

        {this.props.publish.length > 0 && (
          <div className="inset">
            <DatePicker
              startDate={this.props.startDate}
              endDate={this.props.endDate}
              controlEndDate={this.handleEndDate}
              controlStartDate={this.handleStartDate}
            />
          </div>
        )}
      </div>
    );
  }
}

const mapStateToProps = state => ({
  endDate: state.assignmentsForm.endDate,
  publish: state.assignmentsForm.publish,
  startDate: state.assignmentsForm.startDate
});

const mapDispatchToProps = dispatch => ({
  updateAssignmentEndDate: value => dispatch(updateAssignmentEndDate(value)),
  updateAssignmentPublish: value => dispatch(updateAssignmentPublish(value)),
  updateAssignmentStartDate: value => dispatch(updateAssignmentStartDate(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Publish);
