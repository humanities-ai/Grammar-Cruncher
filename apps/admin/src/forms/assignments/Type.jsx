import React from "react";
import { connect } from "react-redux";
import Passage from "./Passage";
import Vocab from "./Vocab";

const Type = props => {
  switch (props.assignmentTypeSelection[0]) {
    case "passage":
      return <Passage />;
    case "vocab list":
      return <Vocab />;
    default:
      return null;
  }
};

const mapStateToProps = state => ({
  assignmentTypeSelection: state.assignmentsForm.assignmentTypeSelection
});

export default connect(mapStateToProps)(Type);
