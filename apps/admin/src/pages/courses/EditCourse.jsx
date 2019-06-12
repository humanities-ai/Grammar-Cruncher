import React, { Component } from "react";
import { connect } from "react-redux";
import { Redirect, withRouter } from "react-router-dom";
import { addCourseInfo } from "../../actions/forms/coursesActions";
import CourseForm from "../../forms/courses";
import PageTemplate from "../../components/PageTemplate";

class EditCourse extends Component {
  state = { redirect: false };

  componentDidMount() {
    const routeState = this.props.location.state;

    if (routeState === undefined || routeState.course === undefined) {
      return this.setState({ redirect: true });
    }

    this.props.addCourseInfo(routeState.course, routeState.course.name);
  }

  render() {
    if (this.props.redirect) {
      return <Redirect to={`/admin/courses`} />;
    }

    return (
      <PageTemplate preventAlertClose={true} title="Edit Course">
        <CourseForm type="edit" />
      </PageTemplate>
    );
  }
}

const mapDispatchToProps = dispatch => ({
  addCourseInfo: (courseInfo, courseName) =>
    dispatch(addCourseInfo(courseInfo, courseName))
});

export default withRouter(
  connect(
    null,
    mapDispatchToProps
  )(EditCourse)
);
