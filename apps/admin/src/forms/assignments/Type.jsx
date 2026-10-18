import React from "react";
import { connect } from "react-redux";
import Passage from "./Passage";
import Vocab from "./Vocab";
import FreeForm from "./FreeForm"

const Type = props => {
  switch (props.assignmentTypeSelection[0]) {
    case "passage":
      return <Passage />;
    case "vocab list":
      return <Vocab />;
    case "free form":
      return <FreeForm/>
    default:
      return null;
  }
};

const mapStateToProps = state => ({
  assignmentTypeSelection: state.assignmentsForm.assignmentTypeSelection
});

export default connect(mapStateToProps)(Type);
