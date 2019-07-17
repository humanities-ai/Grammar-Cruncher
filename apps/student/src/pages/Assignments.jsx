import React, { Component } from "react";
import { connect } from "react-redux";
import { Redirect, withRouter } from "react-router-dom";
import {
  getAllAssignments,
  getAllCourses
} from "../actions/HTTP-requests/getActions";
import PageTemplate from "../components/PageTemplate";

class Assignments extends Component {
  state = {
    assignments: [],
    validCourse: true
  };

  componentDidMount() {
    this.props.getAllCourses().then(() => this.validCourse());
    this.props.getAllAssignments().then(() => this.findAssignments());
  }

  validCourse = () => {
    const { courses, match } = this.props;
    const valid = courses.some(course => course.id == match.params.courseid);

    if (!valid) return this.setState({ validCourse: false });
  };

  findAssignments = () => {
    const { allAssignments, match } = this.props;
    const matchedAssignments = allAssignments.filter(
      assignment => assignment.course.id == match.params.courseid
    );

    return this.setState({ assignments: matchedAssignments });
  };

  render() {
    const { assignments, validCourse } = this.state;

    if (!validCourse) {
      return <Redirect to={`/`} />;
    }

    return (
      <PageTemplate title="Assignments">
        {assignments.length <= 0 && (
          <div className="bold--md mb-25 center-text">
            No assignments available for this course.
          </div>
        )}
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  allAssignments: state.get.allAssignments,
  courses: state.get.allCourses
});

const mapDispatchToProps = dispatch => ({
  getAllCourses: async () => dispatch(getAllCourses()),
  getAllAssignments: async () => dispatch(getAllAssignments())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(Assignments)
);
