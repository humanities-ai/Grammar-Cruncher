import React, { Component } from "react";
import { connect } from "react-redux";
import { resetSectionForm } from "../../actions/forms/sectionsActions";
import { addSectionName } from "../../actions/HTTP-requests/postActions";
import { updateSectionName } from "../../actions/HTTP-requests/putActions";
import { updateAlert, closeAlert } from "../../actions/components/alertActions";
import { Redirect, withRouter } from "react-router-dom";
import FormContainer from "../../components/FormContainer";
import PropTypes from "prop-types";
import Section from "./Section";

class SectionForm extends Component {
  componentWillUnmount() {
    if (!this.props.submitted) {
      this.props.closeAlert();
    }

    this.props.resetSectionForm();
  }

  handleSubmit = event => {
    event.preventDefault();
    let courseIndex;
    const courseExists = this.props.courses.filter((course, index) => {
      if (course.name === this.props.courseName) {
        courseIndex = index;
        return true;
      } else {
        return false;
      }
    });

    if (courseExists.length) {
      const noSections =
        !Array.isArray(this.props.courses[courseIndex].section) ||
        !this.props.courses[courseIndex].section.length;
      let sectionExists = [];

      if (!noSections) {
        sectionExists = this.props.courses[courseIndex].section.filter(
          item => item.name === this.props.sectionName
        );
      }

      if (!sectionExists.length) {
        if (this.props.type === "add") {
          this.props.addSectionName({
            id: this.props.courses[courseIndex].id,
            courseName: this.props.courseName,
            name: this.props.sectionName
          });
        } else {
          this.props.updateSectionName({
            name: this.props.sectionName,
            courseid: this.props.courses[courseIndex].id,
            sectionid: this.props.sectionID
          });
        }
      } else {
        return this.props.updateAlert({
          message: `section already exists.`,
          type: "warning"
        });
      }
    } else {
      if (this.props.courseName.length === 0) {
        return this.props.updateAlert({
          message: `Please select a course.`,
          type: "warning"
        });
      } else {
        return this.props.updateAlert({
          message: `Course does not exist. Please select a valid course.`,
          type: "warning"
        });
      }
    }
  };

  render() {
    if (this.props.submitted) {
      return <Redirect to="/admin/sections" />;
    }

    return (
      <div>
        <FormContainer
          id="addSection"
          onSubmit={this.handleSubmit}
          finalStep={true}
        >
          <Section />
        </FormContainer>
      </div>
    );
  }
}

const mapStateToProps = state => ({
  submitted: state.sectionsForm.submitted,
  courseName: state.sectionsForm.courseName,
  sectionName: state.sectionsForm.sectionName,
  sectionID: state.sectionsForm.sectionID,
  courses: state.get.allCourses
});

const mapDispatchToProps = dispatch => ({
  resetSectionForm: () => dispatch(resetSectionForm()),
  updateAlert: value => dispatch(updateAlert(value)),
  closeAlert: () => dispatch(closeAlert()),
  addSectionName: value => dispatch(addSectionName(value)),
  updateSectionName: value => dispatch(updateSectionName(value))
});

SectionForm.propTypes = {
  type: PropTypes.oneOf(["add", "edit"]).isRequired
};

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(SectionForm)
);
