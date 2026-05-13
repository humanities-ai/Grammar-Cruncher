import React, { Component } from "react";
import { connect } from "react-redux";
import { updateAssignmentForm } from "../../actions/forms/assignmentsActions";
import { Redirect, withRouter } from "react-router-dom";
import PageTemplate from "../../components/PageTemplate";
import AssignmentForm from "../../forms/assignments";
import moment from "moment";
import { isEmpty } from "../../utils/objUtils";

class EditAssignment extends Component {
  state = { redirect: false };

  componentDidMount() {
    const { assignment } = this.props;

    if (isEmpty(assignment)) {
      return this.setState({ redirect: true });
    }

    //moment.unix(assignment.start / 1000).format("MM/DD/YYYY")

    const obj = {
      assignmentTypeSelection: [assignment.type],
      courseObj: this.props.courses.filter(
        item => item.id === assignment.course.id
      )[0],
      courseValue: assignment.course.name,
      directions: assignment.directions,
      endDate: assignment.due && moment.unix(assignment.due / 1000),
      gradeTypeSelection: [assignment.grade],
      id: assignment.id,
      moduleObj: assignment.module,
      moduleValue: assignment.module.name,
      passage: assignment.passage,
      positions: assignment.position.map(item => ({
        label: "",
        selectedOption: item.punctuation,
        helpText: item.description,
        mapping: item.mapping || ""
      })),
      sectionObj: assignment.section,
      sectionValue: assignment.section.name,
      selectedRow: [assignment.vocabid],
      startDate: assignment.start && moment.unix(assignment.start / 1000),
      name: assignment.name,
      publish: assignment.published ? ["on"] : []
    };

    return this.props.updateAssignmentForm(obj);
  }
  render() {
    if (this.state.redirect) {
      return <Redirect to={`/admin/assignments`} />;
    }

    return (
      <PageTemplate preventAlertClose={true} title="Edit Assignment">
        <AssignmentForm type="edit" />
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  assignment: state.get.specificAssignment,
  courses: state.get.allCourses
});

const mapDispatchToProps = dispatch => ({
  updateAssignmentForm: value => dispatch(updateAssignmentForm(value))
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(EditAssignment)
);
