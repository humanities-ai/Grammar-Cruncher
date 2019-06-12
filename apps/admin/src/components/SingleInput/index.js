import React from "react";
import PropTypes from "prop-types";

const SingleInput = props => {
  if (props.inputType === "text" || props.inputType === "number") {
    return (
      <label className="mb-50">
        <div className="bold--md mb-5">
          {props.required && (
            <span className="color-red-50">* </span>
          )}
          {props.label}
        </div>
        <input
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
