import React, { Component } from "react";
import { connect } from "react-redux";
import {
  updateMatchedObj,
  updateSearchMatch,
  updateSearchValue,
  updatedSelectedWord,
  updateToggleFilter
} from "../../actions/components/dictionaryModalActions";
import {
  resetSearchFilter,
  updateFilteredList
} from "../../actions/components/searchFilterActions";
import uuid from "uuid";
import SearchFilter from "../../components/SearchFilter";
import Pagination from "../../components/Pagination";

class DictionaryView extends Component {
  state = { pageOfItems: [] };

  componentWillUnmount() {
    const { resetSearchFilter, updateFilteredList, words } = this.props;
    resetSearchFilter();
    updateFilteredList(words);
  }

  updateMatchedObj = (obj, bool) => {
    const { updateMatchedObj, updateSearchMatch } = this.props;

    return updateMatchedObj(obj).then(() => updateSearchMatch(bool));
  };

  render() {
    const {
      words,
      filteredList,
      searchValue,
      toggleFilter,
      updateSearchValue,
      updatedSelectedWord,
      updateToggleFilter
    } = this.props;

    return (
      <div>
        <SearchFilter
          alphabeticalKey="spelling"
          keyName="spelling"
          lang="de"
          list={words}
          placeholder="Search dictionary for..."
          posKey="pos"
          selectedFilters={["AlphabeticalFilter", "POSFilter"]}
          searchValue={searchValue}
          toggleFilter={toggleFilter}
          updateMatchedObj={this.updateMatchedObj}
          updateSearchValue={value => updateSearchValue(value)}
          updateToggleFilter={value => updateToggleFilter(value)}
        />

        <div className="mt-25 bold--md">
          {`
            ${filteredList.length} 
            ${filteredList.length === 1 ? "Result found" : "Results found"}
          `}
        </div>
        <div className="wordlist__container">
          {this.state.pageOfItems.map((word, index) => (
            <div className="wordlist__item" key={uuid()}>
              <button
                type="button"
                lang="de"
                className="secondary-btn bold--md"
                onClick={() => updatedSelectedWord(word.spelling)}
              >
                {word.spelling}
              </button>
            </div>
          ))}
        </div>

        <Pagination
          list={filteredList}
          handleResult={pageOfItems => this.setState({ pageOfItems })}
        />
      </div>
    );
  }
}

const mapStateToProps = state => ({
  words: state.get.allWords,
  filteredList: state.searchFilter.filteredList,
  matchedObj: state.dictionaryModal.matchedObj,
  searchValue: state.dictionaryModal.searchValue,
  toggleFilter: state.dictionaryModal.toggleFilter
});

const mapDispatchToProps = dispatch => ({
  resetSearchFilter: () => dispatch(resetSearchFilter()),
  updateFilteredList: value => dispatch(updateFilteredList(value)),
  updateMatchedObj: async value => dispatch(updateMatchedObj(value)),
  updateSearchMatch: value => dispatch(updateSearchMatch(value)),
  updateSearchValue: value => dispatch(updateSearchValue(value)),
  updatedSelectedWord: value => dispatch(updatedSelectedWord(value)),
  updateToggleFilter: value => dispatch(updateToggleFilter(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(DictionaryView);
