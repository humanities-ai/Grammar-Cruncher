import React, { Component } from "react";
import { connect } from "react-redux";
import axios from "axios";
import SubmissionModal from "./SubmissionModal";

class Submission extends Component {
  handleSubmit = () => {
    console.log("Assignment submitted.");
    const positionDescriptions = [];
    const userPositions = [];

    const sentence = this.props.userInput;
    const positions = this.props.positions;
    const sentenceValues = Object.values(sentence);
    let objLength = Object.keys(positions).length;
    let sentenceObjectLength = Object.keys(sentence).length;

    for (let i = 0; i < objLength; i++) {
      positionDescriptions.push(positions[i].description);
    }

    for (let i = 0; i < sentenceObjectLength; i++) {
      userPositions.push(sentenceValues[i].text.toString());
    }

    const submissionData = {
      userInput: userPositions,
      assignmentName: this.props.assignmentName,
      courseName: this.props.courseName,
      moduleName: this.props.moduleName,
      positions: positionDescriptions,
      passage: this.props.passage,
    };

    axios({
      method: "POST",
      url: "https://grammarcruncher.languages.ufl.edu/submission/",
      data: submissionData,
    }).then((response) => {
      if (response.data.status === "success") {
        console.log("Message Sent.");
        this.resetForm();
      } else if (response.data.status === "fail") {
        console.log("Message failed to send.");
      }
    });
  };

  render() {
    const shouldSubmit = this.props.submit;
    if (shouldSubmit === true) {
      // this.handleSubmit();
      return <SubmissionModal />;
    }

    return <div></div>;
  }
}

const mapStateToProps = (state) => ({
  userInput: state.assignment.sentence,
  assignmentName: state.get.assignment.name,
  courseName: state.get.assignment.course.name,
  moduleName: state.get.assignment.module.name,
  positions: state.get.assignment.position,
  passage: state.get.assignment.passage,
});

export default connect(mapStateToProps)(Submission);
