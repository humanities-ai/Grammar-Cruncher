import React, { Component } from "react";
import { connect } from "react-redux";
import {
  updateSectionName,
  updateCourseName,
  updateSectionID,
  updateCourseObj
} from "../../actions/forms/sectionsActions";
import { Redirect, withRouter } from "react-router-dom";
import SectionForm from "../../forms/sections";
import PageTemplate from "../../components/PageTemplate";

class EditSection extends Component {
  state = { redirect: false };

  componentDidMount() {
    const routeState = this.props.location.state;

    if (routeState === undefined || routeState.course === undefined) {
      return this.setState({ redirect: true });
    }

    this.props.updateCourseName(routeState.course.name);
    this.props.updateCourseObj(routeState.course);
    this.props.updateSectionName(routeState.section.name);
    this.props.updateSectionID(routeState.section.id);
  }

  render() {
    if (this.props.redirect) {
      return <Redirect to={`/admin/section`} />;
    }

    return (
      <PageTemplate preventAlertClose={true} title="Edit Section">
        <SectionForm type="edit" />
      </PageTemplate>
    );
  }
}

const mapDispatchToProps = dispatch => ({
  updateSectionName: value => dispatch(updateSectionName(value)),
  updateCourseName: value => dispatch(updateCourseName(value)),
  updateSectionID: value => dispatch(updateSectionID(value)),
  updateCourseObj: value => dispatch(updateCourseObj(value))
});

export default withRouter(
  connect(
    null,
    mapDispatchToProps
  )(EditSection)
);
