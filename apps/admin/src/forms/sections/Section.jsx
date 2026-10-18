import React, { Component } from "react";
import { connect } from "react-redux";
import { getAllCourses } from "../../actions/HTTP-requests/getActions";
import {
  updateCourseName,
  updateSectionName,
  updateCourseObj
} from "../../actions/forms/sectionsActions";
import AutoComplete from "../../components/AutoComplete";
import SingleInput from "../../components/SingleInput";

class Section extends Component {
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
            content={this.props.sectionName}
            controlChange={event =>
              this.props.updateSectionName(event.target.value)
            }
            inputType="text"
            label="Section Name:"
            maxLength="12"
            name="add-section"
            required={true}
          />
        </div>
      </React.Fragment>
    );
  }
}

const mapStatetoProps = state => ({
  courses: state.get.allCourses,
  courseName: state.sectionsForm.courseName,
  sectionName: state.sectionsForm.sectionName
});

const mapDispatchtoProps = dispatch => ({
  getAllCourses: () => dispatch(getAllCourses()),
  updateCourseName: value => dispatch(updateCourseName(value)),
  updateSectionName: value => dispatch(updateSectionName(value)),
  updateCourseObj: value => dispatch(updateCourseObj(value))
});

export default connect(
  mapStatetoProps,
  mapDispatchtoProps
)(Section);
