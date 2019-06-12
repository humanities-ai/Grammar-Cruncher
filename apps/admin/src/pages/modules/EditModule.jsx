import React, { Component } from "react";
import { connect } from "react-redux";
import {
  updateModuleName,
  updateCourseName,
  updateModuleID,
  updateCourseObj
} from "../../actions/forms/modulesActions";
import { Redirect, withRouter } from "react-router-dom";
import ModuleForm from "../../forms/modules";
import PageTemplate from "../../components/PageTemplate";

class EditModule extends Component {
  state = { redirect: false };

  componentDidMount() {
    const routeState = this.props.location.state;

    if (routeState === undefined || routeState.course === undefined) {
      return this.setState({ redirect: true });
    }

    this.props.updateCourseName(routeState.course.name);
    this.props.updateCourseObj(routeState.course);
    this.props.updateModuleName(routeState.module.name);
    this.props.updateModuleID(routeState.module.id);
  }

  render() {
    if (this.props.redirect) {
      return <Redirect to={`/admin/modules`} />;
    }

    return (
      <PageTemplate preventAlertClose={true} title="Edit Module">
        <ModuleForm type="edit" />
      </PageTemplate>
    );
  }
}

const mapDispatchToProps = dispatch => ({
  updateModuleName: value => dispatch(updateModuleName(value)),
  updateCourseName: value => dispatch(updateCourseName(value)),
  updateModuleID: value => dispatch(updateModuleID(value)),
  updateCourseObj: value => dispatch(updateCourseObj(value))
});

export default withRouter(
  connect(
    null,
    mapDispatchToProps
  )(EditModule)
);
