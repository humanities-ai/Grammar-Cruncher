import React from "react";
import PropTypes from "prop-types";
import uuid from "uuid";

const SingleInput = props => {
  if (props.inputType === "text" || props.inputType === "number") {
    // The visible text names the input twice over: it is inside the <label>, and aria-labelledby
    // points at it.
    const labelId = uuid();
    return (
      <label className="mb-50">
        <div id={labelId} className="bold--md mb-5">
          {props.required && (
            <span className="color-red-50">* </span>
          )}
          {props.label}
        </div>
        <input
          aria-labelledby={labelId}
          className={`
            ${!props.customStyle && "default"}
            ${props.className}
          `}
          disabled={props.disabled}
          lang={props.lang}
          maxLength={props.maxLength}
          name={props.name}
          onChange={props.controlChange}
          onClick={props.controlClick}
          placeholder={props.placeholder}
          required={props.required}
          type={props.inputType}
          value={props.content}
        />
      </label>
    );
  }

  return (
    <input
      aria-label={props.label || props.content || props.name}
      className={`
        ${!props.customStyle && "default"}
        ${props.className}
      `}
      disabled={props.disabled}
      lang={props.lang}
      maxLength={props.maxLength}
      name={props.name}
      onChange={props.controlChange}
      onClick={props.controlClick}
      placeholder={props.placeholder}
      required={props.required}
      type={props.inputType}
      value={props.content}
    />
  );
};

SingleInput.defaultProps = {
  lang: "en"
};

SingleInput.propTypes = {
  className: PropTypes.string,
  content: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  controlChange: PropTypes.func,
  controlClick: PropTypes.func,
  customStyle: PropTypes.bool,
  disabled: PropTypes.bool,
  inputType: PropTypes.oneOf(["text", "number", "submit", "button"]).isRequired,
  label: function(props, propName, componentName) {
    if (props["inputType"] === "text" || props["inputType"] === "number") {
      if (props[propName] === undefined) {
        return new Error(
          "Need label for input. Use 'label' prop."
        );
      }

      if (typeof props[propName] != "string") {
        return new Error(
          "label should be a string"
        );
      }
    }
  },
  lang: PropTypes.string,
  maxLength: PropTypes.string,
  name: PropTypes.string.isRequired,
  placeholder: PropTypes.string,
  required: PropTypes.bool,
};

export default SingleInput;
