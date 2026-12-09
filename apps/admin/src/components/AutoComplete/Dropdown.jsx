import React, { useRef, useState } from "react";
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

  // react-autosuggest 9.4.3 passes shouldRenderSuggestions only the value, no reason. With
  // "always true", Escape with no list open (it sets the value to "") fetched every course and
  // opened the list over the fields below. So the list may show once the user has typed, or has
  // asked for it by focusing or clicking the field, or with ArrowUp or ArrowDown. Escape takes
  // that request back. The capture handlers run before the input's own.
  const opened = useRef(false);
  const requestList = () => {
    opened.current = true;
  };
  const trackKeys = event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      opened.current = true;
    } else if (event.key === "Escape") {
      opened.current = false;
    }
  };

  const config = {
    getSuggestions: value => filterList(value, list, keyName),
    handleClearSuggestions: () => setSuggestions([]),
    handleFetchSuggestion: ({ value }) =>
      setSuggestions(config.getSuggestions(value, list)),
    handleRenderSuggestion: suggestion => <div>{suggestion[keyName]}</div>,
    handleSuggestionValue: suggestion => suggestion,
    shouldRenderSuggestions: value =>
      opened.current || value.trim().length > 0
  };

  const inputProps = {
    value: searchValue,
    onChange: (event, { newValue }) => {
      event.preventDefault();
      return updateSearch(event, newValue, list, controlUpdate, keyName);
    },
    onBlur: () => {
      opened.current = false;
    },
    "aria-labelledby": labelId,
    type: "text",
    placeholder: placeholder,
    required
  };
  if (invalid) inputProps["aria-invalid"] = true;
  if (describedBy) inputProps["aria-describedby"] = describedBy;

  return (
    <div
      className="auto-complete--dropdown"
      onKeyDownCapture={trackKeys}
      onFocusCapture={requestList}
      onMouseDownCapture={requestList}
    >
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
