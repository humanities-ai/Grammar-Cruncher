import React, { useState } from "react";
import Autosuggest from "react-autosuggest";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { filterList, updateSearch } from "../../utils/autoCompleteUtils";
import PropTypes from "prop-types";
import uuid from "uuid";

const Dropdown = props => {
  const {
    controlClear,
    controlUpdate,
    describedBy,
    errorMsg,
    invalid,
    keyName,
    label,
    list,
    placeholder,
    required,
    searchValue
  } = props;

  const [suggestions, setSuggestions] = useState([]);
  // The input sits inside the <label> together with its open suggestion list, so the wrapping
  // label's text grows with the options. aria-labelledby names the input by the label text only.
  const [labelId] = useState(() => uuid());

  const config = {
    getSuggestions: value => filterList(value, list, keyName),
    handleClearSuggestions: () => setSuggestions([]),
    handleFetchSuggestion: ({ value }) =>
      setSuggestions(config.getSuggestions(value, list)),
    handleRenderSuggestion: suggestion => <div>{suggestion[keyName]}</div>,
    handleSuggestionValue: suggestion => suggestion,
    shouldRenderSuggestions: () => true
  };

  const inputProps = {
    value: searchValue,
    onChange: (event, { newValue }) => {
      event.preventDefault();
      return updateSearch(event, newValue, list, controlUpdate, keyName);
    },
    "aria-labelledby": labelId,
    type: "text",
    placeholder: placeholder,
    required
  };
  if (invalid) inputProps["aria-invalid"] = true;
  if (describedBy) inputProps["aria-describedby"] = describedBy;

  return (
    <div className="auto-complete--dropdown">
      <label>
        <div id={labelId} className="bold--md mb-5">
          {required && <span className="color-red-50">* </span>}
          {label}
        </div>
        {!list.length ? (
          <div className="reg--sm">{errorMsg}</div>
        ) : (
          <React.Fragment>
            <Autosuggest
              suggestions={suggestions}
              onSuggestionsFetchRequested={config.handleFetchSuggestion}
              onSuggestionsClearRequested={config.handleClearSuggestions}
              getSuggestionValue={config.handleSuggestionValue}
              shouldRenderSuggestions={config.shouldRenderSuggestions}
              renderSuggestion={config.handleRenderSuggestion}
              inputProps={inputProps}
              focusInputOnSuggestionClick={false}
            />
            {searchValue && (
              <button
                aria-label="clear selected option"
                className="auto-complete__clear-btn"
                onClick={controlClear}
              >
                <FontAwesomeIcon
                  className="color-black-60"
                  icon="times-circle"
                />
              </button>
            )}
          </React.Fragment>
        )}
      </label>
    </div>
  );
};

Dropdown.propTypes = {
  controlClear: PropTypes.func.isRequired,
  controlUpdate: PropTypes.func.isRequired,
  describedBy: PropTypes.string,
  errorMsg: PropTypes.string.isRequired,
  invalid: PropTypes.bool,
  keyName: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  list: PropTypes.array.isRequired,
  placeholder: PropTypes.string.isRequired,
  required: PropTypes.bool,
  searchValue: PropTypes.string.isRequired
};

export default Dropdown;
