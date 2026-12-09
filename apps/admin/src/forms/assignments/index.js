import React, { Component } from "react";
import { connect } from "react-redux";
import { Redirect, withRouter } from "react-router-dom";
import {
  getAllCourses,
  getAllWords,
  getVocabLists
} from "../../actions/HTTP-requests/getActions";
import { updateAssignment } from "../../actions/HTTP-requests/putActions";
import { closeAlert, updateAlert } from "../../actions/components/alertActions";
import { addAssignment } from "../../actions/HTTP-requests/postActions";
import { resetAssignmentForm } from "../../actions/forms/assignmentsActions";
import {
  recycleAvailable,
  recycleBodyFields,
  recycleCountError
} from "../../utils/recycleUtils";
import PropTypes from "prop-types";
import moment from "moment";
import GeneralInfo from "./GeneralInfo";
import Directions from "./Directions";
import FormContainer from "../../components/FormContainer";
import Positions from "./Positions";
import Publish from "./Publish";
import Type from "./Type";

class AssignmentForm extends Component {
  state = { step: 0, invalidFields: [] };

  componentDidMount() {
    this.props.getAllCourses();
    this.props.getAllWords();
    this.props.getVocabLists();
  }

  componentWillUnmount() {
    if (!this.props.submitted) {
      this.props.closeAlert();
    }

    return this.props.resetAssignmentForm();
  }

  handleClassCheck = () => {
    const { courseObj, moduleObj, sectionObj } = this.props;

    if (!courseObj || !moduleObj || !sectionObj) {
      return false;
    } else {
      return true;
    }
  };

  // Moving to another step clears the old invalid marks; the step check below sets them again.
  handleStepChange = value =>
    this.setState({ step: value, invalidFields: [] });

  handleSubmit = e => {
    e.preventDefault();
    const { type } = this.props;

    const obj = {
      name: this.props.name,
      moduleid: this.props.moduleObj.id,
      sectionid: this.props.sectionObj.id,
      grade: this.props.grade[0],
      type: this.props.assignmentTypeSelection[0],
      published: this.props.publish.length,
      start: this.props.startDate
        ? moment(this.props.startDate).valueOf()
        : null,
      due: this.props.endDate ? moment(this.props.endDate).valueOf() : null,
      vocabid: this.props.selectedRow.length ? this.props.selectedRow[0] : null,
      passage: this.props.passage,
      position: this.props.positions.map(item => {
        return {
          description: item.helpText,
          punctuation: item.selectedOption,
          mapping: item.mapping || ""
        };
      }),
      directions: this.props.directions,
      // R0/R4: adds nothing while Recycle is unavailable, so the body is today's.
      ...recycleBodyFields({
        typeSelection: this.props.assignmentTypeSelection,
        recycle: this.props.recycle,
        recycleOrderSelection: this.props.recycleOrderSelection,
        recycleCounts: this.props.recycleCounts
      })
    };

    if (type === "edit") {
      return this.props.updateAssignment(this.props.id, obj);
    } else if (type === "add") {
      return this.props.addAssignment(obj);
    }
  };

  renderStep = () => {
    switch (this.state.step) {
      case 0:
        return <GeneralInfo invalidFields={this.state.invalidFields} />;
      case 1:
        const classAdded = this.handleClassCheck();
        if (classAdded) {
          this.props.closeAlert();
          return <Directions />;
        } else {
          // R24: name the step and the missing fields, in the alert and on the fields.
          const { courseObj, moduleObj, sectionObj } = this.props;
          const missing = [
            !courseObj && "course",
            !moduleObj && "module",
            !sectionObj && "section"
          ].filter(Boolean);
          this.props.updateAlert({
            message: `Assignment needs to belong to a course, module, and section. General Info (Step 1 of 5), missing: ${missing.join(
              ", "
            )}.`,
            type: "warning"
          });
          return this.setState({ step: 0, invalidFields: missing });
        }
      case 2:
        return <Type />;
      case 3:
        const isVocabList = this.props.assignmentTypeSelection.includes(
          "vocab list"
        );
        if (isVocabList && !this.props.selectedRow.length) {
          this.props.updateAlert({
            message: "Please select a vocab list.",
            type: "warning"
          });
          return this.setState({ step: 2 });
        }
        // R3: only while Recycle is available (R0) and the type is vocab list.
        const recycleError =
          isVocabList && recycleAvailable()
            ? recycleCountError(this.props.recycle, this.props.recycleCounts)
            : null;
        if (recycleError) {
          this.props.updateAlert({
            message: recycleError,
            type: "warning"
          });
          return this.setState({ step: 2 });
        }
        this.props.closeAlert();
        return <Positions />;
      case 4:
        return <Publish />;
      default:
        return null;
    }
  };

  render() {
    if (this.props.submitted) {
      return <Redirect to="/admin/assignments" />;
    }

    return (
      <FormContainer
        id="addAssignment"
        onSubmit={this.handleSubmit}
        step={this.state.step}
        finalStep={this.state.step === 4 ? true : false}
        controlStepChange={this.handleStepChange}
        multiPage={true}
      >
        {this.renderStep()}
      </FormContainer>
    );
  }
}

AssignmentForm.propTypes = {
  type: PropTypes.string.isRequired
};

const mapStateToProps = state => ({
  assignmentTypeSelection: state.assignmentsForm.assignmentTypeSelection,
  directions: state.assignmentsForm.directions,
  grade: state.assignmentsForm.gradeTypeSelection,
  endDate: state.assignmentsForm.endDate,
  id: state.assignmentsForm.id,
  courseObj: state.assignmentsForm.courseObj,
  moduleObj: state.assignmentsForm.moduleObj,
  name: state.assignmentsForm.name,
  passage: state.assignmentsForm.passage,
  positions: state.assignmentsForm.positions,
  publish: state.assignmentsForm.publish,
  recycle: state.assignmentsForm.recycle,
  recycleCounts: state.assignmentsForm.recycleCounts,
  recycleOrderSelection: state.assignmentsForm.recycleOrderSelection,
  sectionObj: state.assignmentsForm.sectionObj,
  selectedRow: state.assignmentsForm.selectedRow,
  startDate: state.assignmentsForm.startDate,
  submitted: state.assignmentsForm.submitted
});

const mapDispatchToProps = dispatch => ({
  addAssignment: value => dispatch(addAssignment(value)),
  closeAlert: () => dispatch(closeAlert()),
  getAllCourses: () => dispatch(getAllCourses()),
  getAllWords: () => dispatch(getAllWords()),
  getVocabLists: () => dispatch(getVocabLists()),
  resetAssignmentForm: () => dispatch(resetAssignmentForm()),
  updateAlert: value => dispatch(updateAlert(value)),
  updateAssignment: (id, body) => dispatch(updateAssignment(id, body))
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(AssignmentForm)
);
