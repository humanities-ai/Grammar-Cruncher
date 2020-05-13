import React, { useState } from "react";
import { Button, Modal } from "react-bootstrap";

function SubmissionModal() {
  const [show, setShow] = useState(false);

  const handleClose = () => setShow(false);
  const handleShow = () => setShow(true);

  const submissionData = {
    userInput: userPositions,
    assignmentName: this.props.assignmentName,
    courseName: this.props.courseName,
    moduleName: this.props.moduleName,
    positions: positionDescriptions,
    passage: this.props.passage,
  };

  return (
    <>
      <Button variant='primary' onClick={handleShow}>
        SHow Modal
      </Button>

      <Modal show={show} onHide={handleClose}>
        <Modal.Header closeButton>
          <Modal.Title>Your Assignment</Modal.Title>
        </Modal.Header>
        <Modal.Body>{submissionData.userPositions}</Modal.Body>
        <Modal.Footer>
          <Button variant='secondary' onClick={handleClose}>
            Close
          </Button>
          <Button variant='primary' onClick={handleClose}>
            Save Changes
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}

const mapStateToProps = (state) => ({
  userInput: state.assignment.sentence,
  assignmentName: state.get.assignment.name,
  courseName: state.get.assignment.course.name,
  moduleName: state.get.assignment.module.name,
  positions: state.get.assignment.position,
  passage: state.get.assignment.passage,
});

export default connect(mapStateToProps)(SubmissionModal);
