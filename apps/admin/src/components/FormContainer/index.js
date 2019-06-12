import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PropTypes from "prop-types";

// Validation check, if pass then go to next step
const handleNextPage = (id, controlStepChange, step) => {
  const form = document.getElementById(`${id}`);
  if (form.reportValidity()) {
    return controlStepChange(step + 1);
  }
};

// Go to last step
const handlePrevPage = (controlStepChange, step) => {
  return controlStepChange(step - 1);
};

const FormContainer = props => {
  return (
    <form id={props.id} onSubmit={props.onSubmit}>
      {props.children}
      <div
        className={`mt-100 form-container__btn-group ${
          props.multiPage ? "form-container__btn-group--multipage" : ""
        }`}
      >
        {props.multiPage && props.step > 0 && (
          <button
            type="button"
            className="bold--md form-container__btn form-container__btn--left"
            onClick={() => handlePrevPage(props.controlStepChange, props.step)}
            disabled={props.step === 0 ? true : false}
          >
            <FontAwesomeIcon className="mr-15" icon="arrow-left" />
            Back
          </button>
        )}
        {!props.finalStep && (
          <button
            type="button"
            className="bold--md form-container__btn form-container__btn--right"
            onClick={() =>
              handleNextPage(props.id, props.controlStepChange, props.step)
            }
          >
            Next
            <FontAwesomeIcon className="ml-15" icon="arrow-right" />
          </button>
        )}
        {props.finalStep && (
          <button
            type="submit"
            className={`bold--md form-container__submit ${
              props.multiPage
                ? "form-container__submit--multipage form-container__btn--right"
                : "form-container__submit--singlepage"
            }`}
          >
            <FontAwesomeIcon className="mr-15" icon="check-circle" />
            Submit
          </button>
        )}
      </div>
    </form>
  );
};

FormContainer.defaultProps = {
  finalStep: true,
  multiPage: false
};

FormContainer.propTypes = {
  children: PropTypes.node.isRequired,
  controlStepChange: function(props, propName, componentName) {
    if (props["multiPage"]) {
      if (props[propName] === undefined) {
        return new Error(
          "Need function for control step change. Use 'controlStepChange' prop."
        );
      }

      if (typeof props[propName] != "function") {
        return new Error("controlStepchange should be a function");
      }
    }
  },
  finalStep: PropTypes.bool,
  id: PropTypes.string.isRequired,
  multiPage: PropTypes.bool,
  onSubmit: PropTypes.func.isRequired,
  step: function(props, propName, componentName) {
    if (props["multiPage"]) {
      if (props[propName] === undefined) {
        return new Error("Need step number. Use 'step' prop.");
      }

      if (typeof props[propName] != "number") {
        return new Error("step should be a number");
      }
    }
  }
};

export default FormContainer;
