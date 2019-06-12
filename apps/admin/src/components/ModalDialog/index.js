import React from "react";
import ReactModal from "react-modal";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PropTypes from "prop-types";

ReactModal.setAppElement(document.getElementById("root"));

const ModalDialog = props => {
  const { ariaLabel, controlCloseMessageModal, message, messageModalIsOpen, type } = props;
  let renderedResult;

  if (type === "delete") {
    renderedResult = (
      <React.Fragment>
        <FontAwesomeIcon
          className="ReactModal__content--delete-icon mb-15"
          icon="exclamation-triangle"
          size="4x"
        />
        <p className="ReactModal__content--desc bold--md mb-50">{message}</p>
        <button
          className="secondary-btn mr-25"
          onClick={() => controlCloseMessageModal("cancel")}
        >
          Cancel
        </button>
        <button
          onClick={() => controlCloseMessageModal("delete")}
          className="negative-btn--high-contrast"
        >
          Delete
        </button>
      </React.Fragment>
    );
  } else if (type === "alert") {
    renderedResult = (
      <React.Fragment>
        <FontAwesomeIcon
          className="ReactModal__content--alert-icon mb-15"
          icon="exclamation-triangle"
          size="4x"
        />
        <p className="ReactModal__content--desc-alert bold--md mb-50">
          {message}
        </p>
        <button
          className="secondary-btn full-width"
          onClick={() => controlCloseMessageModal("cancel")}
        >
          Cancel
        </button>
      </React.Fragment>
    );
  }
  return (
    <ReactModal
      closeTimeoutMS={150}
      overlayClassName="ReactModal__Overlay"
      className="ReactModal__Content ReactModal__message-content"
      isOpen={messageModalIsOpen}
      onRequestClose={controlCloseMessageModal}
      contentLabel={ariaLabel}
    >
      {renderedResult}
    </ReactModal>
  );
};

ModalDialog.propTypes = {
  ariaLabel: function(props, propName, componentName) {
    if (props["messageModalIsOpen"] === true) {
      if (props[propName] === undefined) {
        return new Error("Need aria label for the modal dialog. Use the 'ariaLabel' prop");
      }

      if (typeof props[propName] != "string") {
        return new Error("ariaLabel should be a string");
      }
    }
  },
  controlCloseMessageModal: PropTypes.func.isRequired,
  message: function(props, propName, componentName) {
    if (props["messageModalIsOpen"] === true) {
      if (props[propName] === undefined) {
        return new Error("Need message for modal dialog. Use the 'message' prop");
      }

      if (typeof props[propName] != "string") {
        return new Error("message should be a string");
      }
    }
  },
  messageModalIsOpen: PropTypes.bool.isRequired,
  type: function(props, propName, componentName) {
    if (props["messageModalIsOpen"] === true) {
      if (props[propName] === undefined) {
        return new Error("Need to define if modal dialog is 'delete' or 'alert'. Use the 'type' prop");
      }

      if (typeof props[propName] != "string") {
        return new Error("type should be a string");
      }
    }
  }
};

export default ModalDialog;
