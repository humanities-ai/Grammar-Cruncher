import React from "react";
import ReactModal from "react-modal";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PropTypes from "prop-types";
import { strToArray } from "../../utils/arrUtils";

ReactModal.setAppElement(document.getElementById("root"));

const ModalDialog = props => {
  const {
    ariaLabel,
    content,
    controlCloseMessageModal,
    messageModalIsOpen
  } = props;

  const arr = strToArray(content);

  return (
    <ReactModal
      closeTimeoutMS={150}
      overlayClassName="ReactModal__Overlay"
      className="ReactModal__preview-content"
      isOpen={messageModalIsOpen}
      onRequestClose={controlCloseMessageModal}
      contentLabel={ariaLabel}
    >
      <div className="flex space-between">
        <h2 className="bold--lg">Preview</h2>
        <button
          type="button"
          aria-label="Close preview"
          className="ReactModal__close-btn mb-15"
          onClick={controlCloseMessageModal}
        >
          <FontAwesomeIcon icon="times" size="lg" />
        </button>
      </div>
      <div className="inset">
        {arr.length > 0 &&
          arr.map(item => (
            <div className="draggable-btn ml-15 mb-15 inline-block">{item}</div>
          ))}

        {arr.length === 0 && <div className="bold--sm">Passage is empty</div>}
      </div>
    </ReactModal>
  );
};

ModalDialog.propTypes = {
  ariaLabel: function(props, propName, componentName) {
    if (props["messageModalIsOpen"] === true) {
      if (props[propName] === undefined) {
        return new Error(
          "Need aria label for the modal dialog. Use the 'ariaLabel' prop"
        );
      }

      if (typeof props[propName] != "string") {
        return new Error("ariaLabel should be a string");
      }
    }
  },
  content: PropTypes.string.isRequired,
  controlCloseMessageModal: PropTypes.func.isRequired,
  messageModalIsOpen: PropTypes.bool.isRequired
};

export default ModalDialog;
