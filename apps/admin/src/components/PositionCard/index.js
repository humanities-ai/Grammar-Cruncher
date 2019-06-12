import React from "react";
import PropTypes from "prop-types";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import RadioInput from "../../components/RadioInput";
import Textarea from "../../components/Textarea";
import uuid from "uuid";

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
    <article className="card shadow--small block mb-50">
      <div className="flex space-between mb-50">
        <h3 className="bold--lg">
          {props.selectedOption.includes("none")
            ? `position ${props.label}`
            : `${props.label}`}
        </h3>
        {props.itemIndex !== 0 && (
          <div>
            {props.itemIndex !== 1 && (
              <button className="secondary-btn mr-15" onClick={handleUpBTN}>
                <FontAwesomeIcon icon="arrow-up" />
              </button>
            )}
            {!props.lastIndex && (
              <button className="secondary-btn" onClick={handleDownBTN}>
                <FontAwesomeIcon icon="arrow-down" />
              </button>
            )}
          </div>
        )}
      </div>

      {props.itemIndex !== 0 && (
        <RadioInput
          altFieldset={true}
          controlChange={props.controlSelectedOption}
          legend="Punctuation:"
          name={uuid()}
          options={["comma", "period", "none"]}
          required={true}
          selectedOptions={props.selectedOption}
        />
      )}

      {props.selectedOption.includes("none") && (
        <div className="mb-50">
          <Textarea
            content={props.textareaContent}
            controlChange={event =>
              props.controlTextareaChange(event.target.value)
            }
            label="Help Text:"
            name={uuid()}
            required={true}
            resize={false}
            rows={5}
          />
        </div>
      )}

      {props.itemIndex !== 0 && (
        <div className="flex flex-end">
          <button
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
  controlUpBTN: PropTypes.func.isRequired,
  controlDownBTN: PropTypes.func.isRequired,
  controlDeleteBTN: PropTypes.func.isRequired,
  itemIndex: PropTypes.number.isRequired,
  label: PropTypes.string.isRequired,
  lastIndex: PropTypes.bool.isRequired,
  selectedOption: PropTypes.array.isRequired,
  textareaContent: PropTypes.string
};

export default PositionCard;
