import React from "react";
import PropTypes from "prop-types";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import RadioInput from "../../components/RadioInput";
import Textarea from "../../components/Textarea";

const PositionCard = props => {
  const handleUpBTN = e => {
    e.preventDefault();
    return props.controlUpBTN();
  };

  const handleDownBTN = e => {
    e.preventDefault();
    return props.controlDownBTN();
  };

  const handleDeleteBTN = e => {
    e.preventDefault();
    return props.controlDeleteBTN();
  };

  return (
    <article
      className="card shadow--small block mb-50"
      id={`position-card-${props.itemIndex}`}
    >
      <div className="flex space-between mb-50">
        <h3 className="bold--lg">position {props.label}</h3>

        <div>
          {props.itemIndex !== 0 && (
            <button
              type="button"
              id={`position-${props.itemIndex}-up`}
              aria-label={`Move position ${props.itemIndex + 1} up`}
              className="secondary-btn mr-15"
              onClick={handleUpBTN}
            >
              <FontAwesomeIcon icon="arrow-up" />
            </button>
          )}
          {!props.lastIndex && (
            <button
              type="button"
              id={`position-${props.itemIndex}-down`}
              aria-label={`Move position ${props.itemIndex + 1} down`}
              className="secondary-btn"
              onClick={handleDownBTN}
            >
              <FontAwesomeIcon icon="arrow-down" />
            </button>
          )}
        </div>
      </div>

      <RadioInput
        altFieldset={true}
        controlChange={props.controlSelectedOption}
        legend="Punctuation:"
        name={`position-${props.itemIndex}-punctuation`}
        options={["comma", "period", "none"]}
        required={true}
        selectedOptions={[].concat(props.selectedOption)}
      />

      <div className="mb-50">
        <label>
          <div className="bold--md mb-5">ECS Face Mapping:</div>
          <select
            style={{ width: "100%" }}
            value={props.mapping}
            onChange={e => props.controlMappingChange(e.target.value)}
          >
            <option value="">— none —</option>
            <option value="WHO">WHO</option>
            <option value="WHAT">WHAT</option>
            <option value="WHERE">WHERE</option>
            <option value="WHEN">WHEN</option>
            <option value="HOW">HOW</option>
            <option value="WHY">WHY</option>
          </select>
        </label>
      </div>

      <div className="mb-50">
        <Textarea
          content={props.textareaContent}
          controlChange={event =>
            props.controlTextareaChange(event.target.value)
          }
          label="Help Text:"
          name={`position-${props.itemIndex}-help-text`}
          required={true}
          resize={false}
          rows={5}
        />
      </div>

      {props.itemIndex !== 0 && (
        <div className="flex flex-end">
          <button
            type="button"
            aria-label={`Delete position ${props.itemIndex + 1}`}
            className="negative-btn--high-contrast bold--md"
            onClick={handleDeleteBTN}
          >
            Delete
          </button>
        </div>
      )}
    </article>
  );
};

PositionCard.propTypes = {
  controlSelectedOption: PropTypes.func.isRequired,
  controlTextareaChange: PropTypes.func.isRequired,
  controlMappingChange: PropTypes.func.isRequired,
  controlUpBTN: PropTypes.func.isRequired,
  controlDownBTN: PropTypes.func.isRequired,
  controlDeleteBTN: PropTypes.func.isRequired,
  itemIndex: PropTypes.number.isRequired,
  label: PropTypes.string.isRequired,
  lastIndex: PropTypes.bool.isRequired,
  mapping: PropTypes.string.isRequired,
  selectedOption: PropTypes.oneOfType([PropTypes.string, PropTypes.array]).isRequired,
  textareaContent: PropTypes.string
};

export default PositionCard;
