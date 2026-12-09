import React, { Component } from "react";
import { connect } from "react-redux";
import { updateAssignmentPassage } from "../../actions/forms/assignmentsActions";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Textarea from "../../components/Textarea";
import ModalPreview from "../../components/ModalPreview";

class FreeForm extends Component {
  state = { modalIsOpen: false };

  componentDidMount() {
    document.getElementById("AssignmentPassage").focus();
  }

  updatePassage = e => this.props.updateAssignmentPassage(e.target.value);

  handleCloseModal = () => this.setState({ modalIsOpen: false });

  handleOpenPreview = e => {
    e.preventDefault();
    return this.setState({ modalIsOpen: true });
  };

  render() {
    return (
      <div>
        <h2 id="AssignmentPassage" tabIndex="-1" className="bold--lg mb-50">Add Free Form: Step 3 of 5</h2>
        <div className="flex flex-end mb-25">
          <button
            className="primary-btn bold--md"
            onClick={this.handleOpenPreview}
          >
            <FontAwesomeIcon className="mr-15" icon="eye" />
            Preview
          </button>
        </div>
        <div className="inset">
          <Textarea
            content={this.props.passage}
            controlChange={this.updatePassage}
            label="Free Form:"
            name="passage"
            required={true}
            resize={false}
            rows={10}
          />
        </div>
        <ModalPreview
          ariaLabel="preview passage"
          content={this.props.passage}
          controlCloseMessageModal={this.handleCloseModal}
          messageModalIsOpen={this.state.modalIsOpen}
        />
      </div>
    );
  }
}

const mapStateToProps = state => ({
  passage: state.assignmentsForm.passage
});

const mapDispatchToProps = dispatch => ({
  updateAssignmentPassage: value => dispatch(updateAssignmentPassage(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(FreeForm);
