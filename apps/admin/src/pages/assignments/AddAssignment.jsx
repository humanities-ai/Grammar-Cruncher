import React, { Component } from "react";
import PageTemplate from "../../components/PageTemplate";
import AssignmentForm from "../../forms/assignments";

class AddAssignment extends Component {
  render() {
    return (
      <PageTemplate preventAlertClose={true} title="Add Assignment">
        <AssignmentForm type="add" />
      </PageTemplate>
    );
  }
}

export default AddAssignment;
