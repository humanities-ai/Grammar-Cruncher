import React, { useState } from "react";
import { useSelector } from "react-redux";

import { Button, Modal } from "react-bootstrap";

const SubmissionModal = () => {
  const [show, setShow] = useState(false);

  const handleClose = () => setShow(false);
  const handleShow = () => setShow(true);

  const userInput = useSelector((state) => state.assignment.sentence);
  const assignmentName = useSelector((state) => state.get.assignment.name);
  const courseName = useSelector((state) => state.get.assignment.course.name);
  const moduleName = useSelector((state) => state.get.assignment.module.name);
  const positions = useSelector((state) => state.get.assignment.position);
  const passage = useSelector((state) => state.get.assignment.passage);

  return (
    <>
      <Button variant='primary' onClick={handleShow}>
        SHow Modal
      </Button>

      <Modal show={show} onHide={handleClose}>
        <Modal.Header closeButton>
          <Modal.Title>Your Assignment</Modal.Title>
        </Modal.Header>
        <Modal.Body>{`Click Submit to send your answer: ${userInput}${assignmentName}${courseName}${moduleName}${positions}${passage}`}</Modal.Body>
        <Modal.Footer>
          <Button variant='secondary' onClick={handleClose}>
            Close
          </Button>
          <Button variant='primary' onClick={handleClose}>
            Submit
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
};

export default SubmissionModal;
