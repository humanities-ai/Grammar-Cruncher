import React, { Component } from "react";
import { connect } from "react-redux";
import {
  updateAssignmentCourseObj,
  updateAssignmentCourseName,
  updateAssignmentGradeType,
  updateAssignmentModuleObj,
  updateAssignmentModuleName,
  updateAssignmentSectionObj,
  updateAssignmentSectionName,
  updateAssignmentType,
  updateAssignmentName
} from "../../actions/forms/assignmentsActions";
import AutoComplete from "../../components/AutoComplete";
import SingleInput from "../../components/SingleInput";
import RadioInput from "../../components/RadioInput";

// FIXME: max length for name input?

class GeneralInfo extends Component {
  componentDidMount() {
    document.getElementById("AssignmentGeneralInfo").focus();
  }

  handleClearCourseSearch = () => {
    this.props.updateAssignmentCourseObj("");
    this.props.updateAssignmentCourseName("");
    this.props.updateAssignmentModuleObj("");
    this.props.updateAssignmentModuleName("");
    this.props.updateAssignmentSectionObj("");
    this.props.updateAssignmentSectionName("");
  };

  handleClearModuleSearch = () => {
    this.props.updateAssignmentModuleObj("");
    this.props.updateAssignmentModuleName("");
  };

  handleClearSectionSearch = () => {
    this.props.updateAssignmentSectionObj("");
    this.props.updateAssignmentSectionName("");
  };

  updateAssignmentType = value => {
    this.props.updateAssignmentType(value);
  };

  updateCourseSearch = (value, obj) => {
    this.props.updateAssignmentCourseObj(obj);
    this.props.updateAssignmentCourseName(value);
  };

  updateGradeType = value => {
    this.props.updateAssignmentGradeType(value);
  };

  updateModuleSearch = (value, obj) => {
    this.props.updateAssignmentModuleObj(obj);
    this.props.updateAssignmentModuleName(value);
  };

  updateSectionSearch = (value, obj) => {
    this.props.updateAssignmentSectionObj(obj);
    this.props.updateAssignmentSectionName(value);
  };

  render() {
    // R24: the fields the step's check found missing, as { course: true, ... }.
    // A field stays marked only while it is still unset: correcting it clears the mark.
    const { courseObj, moduleObj, sectionObj } = this.props;
    const unset = { course: !courseObj, module: !moduleObj, section: !sectionObj };
    const invalid = (this.props.invalidFields || []).reduce(
      (acc, field) => ({ ...acc, [field]: unset[field] !== false }),
      {}
    );

    return (
      <div>
        <h2 id="AssignmentGeneralInfo" tabIndex="-1" className="bold--lg mb-50">General Info: Step 1 of 5</h2>
        <div className="inset mb-50">
          <SingleInput
            content={this.props.name}
            controlChange={event =>
              this.props.updateAssignmentName(event.target.value)
            }
            inputType="text"
            label="Name:"
            maxLength="50"
            name="assignment-name"
            required={true}
          />
        </div>

        <div className="inset mb-50">
          <div className="mb-50">
            <AutoComplete
              controlClear={this.handleClearCourseSearch}
              controlUpdate={this.updateCourseSearch}
              describedBy={invalid.course ? "AssignmentCourseError" : undefined}
              errorMsg="No courses to display"
              invalid={invalid.course}
              keyName="name"
              label="Select Course:"
              list={this.props.courses}
              placeholder="e.g. GER5006"
              required={true}
              searchValue={this.props.courseValue}
              type="dropdown"
            />
            {invalid.course && (
              <div id="AssignmentCourseError" className="reg--sm mt-5">
                Choose a course from the list. The text entered matches no course.
              </div>
            )}
          </div>

          <div className="mb-50">
            {this.props.courseObj.module && (
              <AutoComplete
                controlClear={this.handleClearModuleSearch}
                controlUpdate={this.updateModuleSearch}
                describedBy={invalid.module ? "AssignmentModuleError" : undefined}
                errorMsg="No modules to display"
                invalid={invalid.module}
                keyName="name"
                label="Select Module:"
                list={this.props.courseObj.module}
                placeholder="e.g. travel"
                required={true}
                searchValue={this.props.moduleValue}
                type="dropdown"
              />
            )}
            {this.props.courseObj.module && invalid.module && (
              <div id="AssignmentModuleError" className="reg--sm mt-5">
                Choose a module from the list.
              </div>
            )}
          </div>

          <div className="mb-50">
            {this.props.courseObj.section && (
              <AutoComplete
                controlClear={this.handleClearSectionSearch}
                controlUpdate={this.updateSectionSearch}
                describedBy={invalid.section ? "AssignmentSectionError" : undefined}
                errorMsg="No sections to display"
                invalid={invalid.section}
                keyName="name"
                label="Select Section:"
                list={this.props.courseObj.section}
                placeholder="e.g. t600"
                required={true}
                searchValue={this.props.sectionValue}
                type="dropdown"
              />
            )}
            {this.props.courseObj.section && invalid.section && (
              <div id="AssignmentSectionError" className="reg--sm mt-5">
                Choose a section from the list.
              </div>
            )}
          </div>
        </div>

        <div className="inset">
          <RadioInput
            altFieldset={true}
            controlChange={this.updateAssignmentType}
            legend="Assignment Type:"
            name="assignment-type"
            options={this.props.assignmentTypes}
            required={true}
            selectedOptions={this.props.assignmentTypeSelection}
          />

          <RadioInput
            altFieldset={true}
            controlChange={this.updateGradeType}
            legend="Grade Type:"
            name="grade-type"
            options={this.props.gradeTypes}
            required={true}
            selectedOptions={this.props.gradeTypeSelection}
          />
        </div>
      </div>
    );
  }
}

const mapStateToProps = state => ({
  assignmentTypes: state.assignmentsForm.assignmentTypes,
  assignmentTypeSelection: state.assignmentsForm.assignmentTypeSelection,
  courseObj: state.assignmentsForm.courseObj,
  courseValue: state.assignmentsForm.courseValue,
  courses: state.get.allCourses,
  gradeTypes: state.assignmentsForm.gradeTypes,
  gradeTypeSelection: state.assignmentsForm.gradeTypeSelection,
  moduleObj: state.assignmentsForm.moduleObj,
  moduleValue: state.assignmentsForm.moduleValue,
  name: state.assignmentsForm.name,
  sectionObj: state.assignmentsForm.sectionObj,
  sectionValue: state.assignmentsForm.sectionValue
});

const mapDispatchToProps = dispatch => ({
  updateAssignmentCourseObj: value =>
    dispatch(updateAssignmentCourseObj(value)),
  updateAssignmentCourseName: value =>
    dispatch(updateAssignmentCourseName(value)),
  updateAssignmentGradeType: value =>
    dispatch(updateAssignmentGradeType(value)),
  updateAssignmentModuleObj: value =>
    dispatch(updateAssignmentModuleObj(value)),
  updateAssignmentModuleName: value =>
    dispatch(updateAssignmentModuleName(value)),
  updateAssignmentSectionObj: value =>
    dispatch(updateAssignmentSectionObj(value)),
  updateAssignmentSectionName: value =>
    dispatch(updateAssignmentSectionName(value)),
  updateAssignmentType: value => dispatch(updateAssignmentType(value)),
  updateAssignmentName: value => dispatch(updateAssignmentName(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(GeneralInfo);
