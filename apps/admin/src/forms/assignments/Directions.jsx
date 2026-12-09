import React, { Component } from "react";
import { connect } from "react-redux";
import { updateAssignmentDirections } from "../../actions/forms/assignmentsActions";
import Textarea from "../../components/Textarea";

class Directions extends Component {
  componentDidMount() {
    document.getElementById("AssignmentDirections").focus();
  }

  updateDirections = e => this.props.updateAssignmentDirections(e.target.value);

  render() {
    return (
      <div>
        <h2 id="AssignmentDirections" tabIndex="-1" className="bold--lg mb-50">Directions: Step 2 of 5</h2>
        <div className="inset">
          <Textarea
            content={this.props.directions}
            controlChange={this.updateDirections}
            label="Directions:"
            name="directions"
            required={true}
            resize={false}
            rows={10}
          />
        </div>
      </div>
    );
  }
}

const mapStateToProps = state => ({
  directions: state.assignmentsForm.directions
});

const mapDispatchToProps = dispatch => ({
  updateAssignmentDirections: value =>
    dispatch(updateAssignmentDirections(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Directions);
