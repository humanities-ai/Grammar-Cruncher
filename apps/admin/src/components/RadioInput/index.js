import React from "react";
import uuid from "uuid";
import PropTypes from "prop-types";

const RadioInput = props => (
  <fieldset
    className={`
  ${!props.altFieldset && "inset"} 
  mb-50
  `}
  >
    <legend
      className={`
      legend--alt bold--md 
      ${props.altFieldset ? "mb-5" : "mb-15"}
    `}
    >
      {props.required && <span className="color-red-50">* </span>}
      {props.legend}
    </legend>
    {props.options.map(value => {
      const id = uuid();
      const labelId = `${id}-label`;
      return (
        <React.Fragment key={value}>
          <input
            aria-labelledby={labelId}
            id={id}
            name={props.name}
            type="radio"
            value={value}
            onChange={e => props.controlChange(e.target.value)}
            checked={props.selectedOptions.includes(value)}
            required={props.required}
          />
          <label
            id={labelId}
            htmlFor={id}
            className={`
              radio-label
              ${props.style === "btn" && "selectable-btn"}
              ${props.className}
            `}
          >
            {value}
          </label>
        </React.Fragment>
      );
    })}
  </fieldset>
);

RadioInput.defaultProps = {
  required: false,
  style: "btn"
};

RadioInput.propTypes = {
  altFieldset: PropTypes.bool,
  className: PropTypes.string,
  controlChange: PropTypes.func.isRequired,
  legend: PropTypes.string.isRequired,
  name: PropTypes.string.isRequired,
  options: PropTypes.array.isRequired,
  required: PropTypes.bool,
  selectedOptions: PropTypes.array.isRequired,
  style: PropTypes.oneOf(["btn", "list"])
};

export default RadioInput;
