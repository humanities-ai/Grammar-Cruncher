import React, { Component } from "react";
import { connect } from "react-redux";
import { resetModuleForm } from "../../actions/forms/modulesActions";
import { addModuleName } from "../../actions/HTTP-requests/postActions";
import { updateModuleName } from "../../actions/HTTP-requests/putActions";
import { updateAlert, closeAlert } from "../../actions/components/alertActions";
import { Redirect, withRouter } from "react-router-dom";
import FormContainer from "../../components/FormContainer";
import PropTypes from "prop-types";
import Module from "./Module";

class ModuleForm extends Component {
  componentWillUnmount() {
    if (!this.props.submitted) {
      this.props.closeAlert();
    }

    this.props.resetModuleForm();
  }

  handleSubmit = event => {
    event.preventDefault();

    const {
      courseObj,
      moduleName,
      type,
      addModuleName,
      updateModuleName,
      moduleID,
      updateAlert,
      courseName
    } = this.props;

    if (courseObj) {
      const noModules =
        !Array.isArray(courseObj.module) || !courseObj.module.length;
      let moduleExists = [];

      if (!noModules) {
        moduleExists = courseObj.module.filter(
          item => item.name === moduleName
        );
      }

      // If module does not exist within course continue to add or edit
      if (!moduleExists.length) {
        if (type === "add") {
          addModuleName({
            id: courseObj.id,
            name: moduleName
          });
        } else {
          updateModuleName({
            name: moduleName,
            courseid: courseObj.id,
            moduleid: moduleID
          });
        }
        // if modules exists display error to user
      } else {
        return updateAlert({
          message: `Module already exists.`,
          type: "warning"
        });
      }
      // if course does not exist determine if input empty or invalid
    } else {
      // if input empty
      if (courseName.length === 0) {
        return updateAlert({
          message: `Please select a course.`,
          type: "warning"
        });
        // course already exists
      } else {
        return updateAlert({
          message: `Course does not exist. Please select a valid course.`,
          type: "warning"
        });
      }
    }
  };

  render() {
    if (this.props.submitted) {
      return <Redirect to="/admin/modules" />;
    }

    return (
      <div>
        <FormContainer
          id="addModule"
          onSubmit={this.handleSubmit}
          finalStep={true}
        >
          <Module />
        </FormContainer>
      </div>
    );
  }
}

const mapStateToProps = state => ({
  submitted: state.modulesForm.submitted,
  courseName: state.modulesForm.courseName,
  moduleName: state.modulesForm.moduleName,
  moduleID: state.modulesForm.moduleID,
  courseObj: state.modulesForm.courseObj,
  courses: state.get.allCourses
});

const mapDispatchToProps = dispatch => ({
  addModuleName: value => dispatch(addModuleName(value)),
  closeAlert: () => dispatch(closeAlert()),
  resetModuleForm: () => dispatch(resetModuleForm()),
  updateAlert: value => dispatch(updateAlert(value)),
  updateModuleName: value => dispatch(updateModuleName(value))
});

ModuleForm.propTypes = {
  type: PropTypes.oneOf(["add", "edit"]).isRequired
};

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(ModuleForm)
);
