import React from "react";
import ReactDOM from "react-dom";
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

// R24: the browser bubble stays, and every field that failed validation is also marked
// (aria-invalid plus a visible message the field is described by) until it is valid again.
// The `invalid` event does not bubble, so the form listens for it in the capture phase.
const fieldLabel = field => {
  const labelledBy = field.getAttribute("aria-labelledby");
  const labelEl = labelledBy && document.getElementById(labelledBy.split(/\s+/)[0]);
  const legend = field.closest("fieldset") && field.closest("fieldset").querySelector("legend");
  const raw = (labelEl || legend || field.closest("label") || field).textContent || "";
  return raw.replace(/\s+/g, " ").replace(/^\s*\*\s*/, "").replace(/\s*:\s*$/, "").trim();
};

const messageFor = field => {
  if (field.validity && field.validity.valueMissing) {
    return `${fieldLabel(field)} is required.`;
  }
  return field.validationMessage;
};

let markCount = 0;

class FormContainer extends React.Component {
  state = { marks: [] };

  formRef = React.createRef();

  componentDidMount() {
    const form = this.formRef.current;
    form.addEventListener("invalid", this.handleInvalid, true);
    form.addEventListener("input", this.prune, true);
    form.addEventListener("change", this.prune, true);
    // A value chosen from a list (AutoComplete) is set by script, with no input event.
    form.addEventListener("click", this.pruneSoon, true);
    form.addEventListener("keyup", this.pruneSoon, true);
    form.addEventListener("focusout", this.pruneSoon, true);
  }

  componentDidUpdate() {
    this.prune();
  }

  componentWillUnmount() {
    const form = this.formRef.current;
    form.removeEventListener("invalid", this.handleInvalid, true);
    form.removeEventListener("input", this.prune, true);
    form.removeEventListener("change", this.prune, true);
    form.removeEventListener("click", this.pruneSoon, true);
    form.removeEventListener("keyup", this.pruneSoon, true);
    form.removeEventListener("focusout", this.pruneSoon, true);
    clearTimeout(this.pruneTimer);
    this.state.marks.forEach(this.release);
  }

  handleInvalid = e => {
    const field = e.target;
    if (!field.closest || this.state.marks.some(m => m.field === field)) return;
    const anchor = field.closest("label") || field.closest("fieldset") || field;
    const host = document.createElement("div");
    anchor.insertAdjacentElement("afterend", host);
    const mark = {
      field,
      host,
      id: `form-error-${markCount++}`,
      text: messageFor(field),
      ownedInvalid: field.getAttribute("aria-invalid") !== "true"
    };
    field.setAttribute("aria-invalid", "true");
    const describedBy = field.getAttribute("aria-describedby");
    field.setAttribute(
      "aria-describedby",
      describedBy ? `${describedBy} ${mark.id}` : mark.id
    );
    this.setState(state => ({ marks: [...state.marks, mark] }));
  };

  // Undo what a mark added to the field and drop its message host.
  release = mark => {
    const { field, host, id, ownedInvalid } = mark;
    if (ownedInvalid) field.removeAttribute("aria-invalid");
    const rest = (field.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter(token => token && token !== id)
      .join(" ");
    if (rest) field.setAttribute("aria-describedby", rest);
    else field.removeAttribute("aria-describedby");
    if (host.parentNode) host.parentNode.removeChild(host);
  };

  pruneSoon = () => {
    clearTimeout(this.pruneTimer);
    this.pruneTimer = setTimeout(this.prune, 0);
  };

  // Marks whose field is valid again (or gone) come off.
  prune = () => {
    const done = this.state.marks.filter(
      m => !m.field.isConnected || m.field.validity.valid
    );
    if (!done.length) return;
    done.forEach(this.release);
    this.setState(state => ({
      marks: state.marks.filter(m => !done.includes(m))
    }));
  };

  render() {
    const props = this.props;
    return (
      <form id={props.id} onSubmit={props.onSubmit} ref={this.formRef}>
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
        {this.state.marks.map(m =>
          ReactDOM.createPortal(
            <div id={m.id} className="reg--sm mt-5">
              {m.text}
            </div>,
            m.host,
            m.id
          )
        )}
      </form>
    );
  }
}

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
