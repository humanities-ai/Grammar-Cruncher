import React from "react";
import uuid from "uuid";
import PropTypes from "prop-types";

const CheckboxInput = props => (
  <fieldset className="inset">
    <legend className="legend--alt bold--md mb-15">{props.legend}</legend>
    {props.options.map(value => {
      const id = uuid();
      const labelId = `${id}-label`;
      return (
        <React.Fragment key={value}>
          <input
            aria-labelledby={labelId}
            id={id}
            name={props.name}
            type="checkbox"
            value={value}
            onChange={e => props.controlChange(e.target.value)}
            checked={props.selectedOptions.includes(value)}
            required={props.required}
          />
          <label
            id={labelId}
            htmlFor={id}
            className={`
              label--checkbox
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

CheckboxInput.defaultProps = {
  required: false
};

CheckboxInput.propTypes = {
  className: PropTypes.string,
  controlChange: PropTypes.func.isRequired,
  legend: PropTypes.string.isRequired,
  name: PropTypes.string.isRequired,
  options: PropTypes.array.isRequired,
  required: PropTypes.bool,
  selectedOptions: PropTypes.array.isRequired
};

export default CheckboxInput;