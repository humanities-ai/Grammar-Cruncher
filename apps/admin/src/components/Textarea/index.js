import React from "react";
import PropTypes from "prop-types";
import uuid from "uuid";

const Textarea = props => {
  const labelId = uuid();
  return (
  <label>
    <div id={labelId} className="bold--md mb-5">
      {props.required && (
        <span className="color-red-50">* </span>
      )}
      {props.label}
    </div>
    <textarea
      aria-labelledby={labelId}
      className={props.className}
      cols={props.cols}
      maxLength={props.maxLength}
      name={props.name}
      onChange={props.controlChange}
      placeholder={props.placeholder}
      required={props.required}
      rows={props.rows}
      style={props.resize ? null : { resize: "none" }}
      value={props.content} 
    />
  </label>
  );
};

Textarea.propTypes = {
  className: PropTypes.string,
  cols: PropTypes.number,
  content: PropTypes.string.isRequired,
  controlChange: PropTypes.func.isRequired,
  label: PropTypes.string.isRequired,
  maxLength: PropTypes.string,
  name: PropTypes.string.isRequired,
  placeholder: PropTypes.string,
  resize: PropTypes.bool,
  rows: PropTypes.number.isRequired,
  requried: PropTypes.bool
};

export default Textarea;