import React, { useState } from "react";
import Autosuggest from "react-autosuggest";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { filterList } from "../../utils/autoCompleteUtils";
import PropTypes from 'prop-types';

const Search = props => {

  const {
    controlClear,
    controlUpdate,
    label,
    lang,
    list,
    keyName,
    placeholder,
    searchValue
  } = props;

  const [suggestions, setSuggestions] = useState([]);

  const config = {
    getSuggestions: value => filterList(value, list, keyName, true, true),
    handleClearSuggestions: () => setSuggestions([]),
    handleFetchSuggestion: ({ value }) =>
      setSuggestions(config.getSuggestions(value, list)),
    handleRenderSuggestion: suggestion => (
      <div lang={lang}>{suggestion[keyName]}</div>
    ),
    handleSuggestionValue: suggestion => suggestion[keyName]
  };

  const inputProps = {
    value: searchValue,
    onChange: (event, { newValue }) => controlUpdate(newValue),
    type: "text",
    placeholder: placeholder,
    // A placeholder is not a label: name the box (the name keeps the placeholder text).
    "aria-label": label || placeholder,
    lang
  };

  // react-autowhatever already renders the listbox (the inner ul), so the wrapper it hands us must
  // not be a second one nested inside it. The library gives no prop for the inner listbox's name or
  // the combobox's aria-controls, so both are set as the wrapper's ref is attached.
  const renderSuggestionsContainer = ({ containerProps, children }) => {
    const rest = Object.assign({}, containerProps);
    const ref = rest.ref;
    delete rest.role;
    delete rest.ref;
    return (
      <div
        {...rest}
        ref={node => {
          if (typeof ref === "function") {
            ref(node);
          }
          if (!node) {
            return;
          }
          const listbox = node.querySelector('[role="listbox"]');
          if (listbox) {
            listbox.setAttribute("aria-label", label || placeholder);
          }
          // The combobox container (role set by the library) also needs aria-controls.
          const combobox = node.closest('[role="combobox"]');
          if (combobox) {
            combobox.setAttribute("aria-controls", containerProps.id);
          }
        }}
      >
        {children}
      </div>
    );
  };

  return (
    <React.Fragment>
    <Autosuggest
    suggestions={suggestions}
    onSuggestionsFetchRequested={config.handleFetchSuggestion}
    onSuggestionsClearRequested={config.handleClearSuggestions}
    getSuggestionValue={config.handleSuggestionValue}
    renderSuggestion={config.handleRenderSuggestion}
    renderSuggestionsContainer={renderSuggestionsContainer}
    inputProps={inputProps}
    focusInputOnSuggestionClick={false}
  />
  {searchValue && (
    <button
      aria-label="clear selected option"
      className="auto-complete__clear-btn"
      onClick={controlClear}
    >
      <FontAwesomeIcon className="color-black-60" icon="times-circle" />
    </button>
  )}
    </React.Fragment>
  );

}

Search.defaultProps = {
  lang: "en"
};

Search.propTypes = {
  controlClear: PropTypes.func.isRequired,
  controlUpdate: PropTypes.func.isRequired,
  keyName: PropTypes.string.isRequired,
  label: PropTypes.string,
  lang: PropTypes.string.isRequired,
  list: PropTypes.array.isRequired,
  placeholder: PropTypes.string.isRequired,
  searchValue: PropTypes.string.isRequired
};

export default Search;