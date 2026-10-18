import React, { Component } from "react";
import { connect } from "react-redux";
import { resetCourseInfo } from "../../actions/forms/coursesActions";
import { addCourseName } from "../../actions/HTTP-requests/postActions";
import { updateCourseName } from "../../actions/HTTP-requests/putActions";
import { updateAlert, closeAlert } from "../../actions/components/alertActions";
import { Redirect, withRouter } from "react-router-dom";
import FormContainer from "../../components/FormContainer";
import PropTypes from "prop-types";
import Course from "./Course";

class CourseForm extends Component {
  componentWillUnmount() {
    if (!this.props.submitted) {
      this.props.closeAlert();
    }

    return this.props.resetCourseInfo();
  }

  handleSubmit = event => {
    event.preventDefault();

    if (this.props.type === "add") {
      const courseExists = this.props.courses.map(course =>
        course.name === this.props.courseName ? true : false
      );

      if (courseExists.includes(true)) {
        return this.props.updateAlert({
          message: `${this.props.courseName} already exists.`,
          type: "warning"
        });
      } else {
        return this.props.addCourseName({
          name: this.props.courseName
        });
      }
    }

    if (this.props.type === "edit") {
      this.props.updateCourseName({
        id: this.props.courseID,
        name: this.props.courseName
      });
    }
  };

  render() {
    if (this.props.submitted) {
      return <Redirect to="/admin/courses" />;
    }

    return (
      <div>
        <FormContainer
          id="addCourse"
          onSubmit={this.handleSubmit}
          finalStep={true}
        >
          <Course />
        </FormContainer>
      </div>
    );
  }
}

const mapStateToProps = state => ({
  courses: state.get.allCourses,
  courseID: state.coursesForm.courseInfo.id,
  courseName: state.coursesForm.courseName,
  submitted: state.coursesForm.submitted
});

const mapDispatchToProps = dispatch => ({
  addCourseName: value => dispatch(addCourseName(value)),
  closeAlert: () => dispatch(closeAlert()),
  resetCourseInfo: () => dispatch(resetCourseInfo()),
  updateAlert: value => dispatch(updateAlert(value)),
  updateCourseName: value => dispatch(updateCourseName(value))
});

CourseForm.propTypes = {
  type: PropTypes.oneOf(["add", "edit"]).isRequired
};

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(CourseForm)
);
