import React, { Component } from "react";
import { connect } from "react-redux";
import { getAllCourses } from "../../actions/HTTP-requests/getActions";
import {
  updateCourseName,
  updateModuleName,
  updateCourseObj
} from "../../actions/forms/modulesActions";
import AutoComplete from "../../components/AutoComplete";
import SingleInput from "../../components/SingleInput";

class Module extends Component {
  componentDidMount() {
    this.props.getAllCourses();
  }

  updateCourseSearch = (value, obj) => {
    const { updateCourseName, updateCourseObj } = this.props;
    updateCourseName(value);
    updateCourseObj(obj || "");
  };

  handleClearCourseSearch = () => {
    const { updateCourseName, updateCourseObj } = this.props;
    updateCourseName("");
    updateCourseObj("");
  };

  render() {
    return (
      <React.Fragment>
        <div className="inset mb-50">
          <AutoComplete
            controlClear={this.handleClearCourseSearch}
            controlUpdate={this.updateCourseSearch}
            errorMsg="No courses to display"
            keyName="name"
            label="Select Course:"
            list={this.props.courses}
            placeholder="e.g. GER5006"
            required={true}
            searchValue={this.props.courseName}
            type="dropdown"
          />
        </div>
        <div className="inset">
          <SingleInput
            content={this.props.moduleName}
            controlChange={event =>
              this.props.updateModuleName(event.target.value)
            }
            inputType="text"
            label="Module Name:"
            maxLength="20"
            name="add-module"
            required={true}
          />
        </div>
      </React.Fragment>
    );
  }
}

const mapStatetoProps = state => ({
  courses: state.get.allCourses,
  courseName: state.modulesForm.courseName,
  moduleName: state.modulesForm.moduleName
});

const mapDispatchtoProps = dispatch => ({
  getAllCourses: () => dispatch(getAllCourses()),
  updateCourseName: value => dispatch(updateCourseName(value)),
  updateModuleName: value => dispatch(updateModuleName(value)),
  updateCourseObj: value => dispatch(updateCourseObj(value))
});

export default connect(
  mapStatetoProps,
  mapDispatchtoProps
)(Module);
