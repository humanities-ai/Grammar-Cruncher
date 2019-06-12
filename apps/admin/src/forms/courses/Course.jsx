import React from "react";
import { connect } from "react-redux";
import { updateCourseName } from "../../actions/forms/coursesActions";
import SingleInput from "../../components/SingleInput";

const Course = props => (
  <div className="inset">
    <SingleInput
      content={props.courseName}
      controlChange={event => props.updateCourseName(event.target.value)}
      inputType="text"
      label="Course Name:"
      maxLength="12"
      name="add-course"
      required={true}
    />
  </div>
);

const mapStatetoProps = state => ({
  courseName: state.coursesForm.courseName
});

const mapDispatchtoProps = dispatch => ({
  updateCourseName: value => dispatch(updateCourseName(value))
});

export default connect(
  mapStatetoProps,
  mapDispatchtoProps
)(Course);
