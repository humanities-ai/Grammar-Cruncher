import React, { Component } from "react";
import { connect } from "react-redux";
import { Link, Redirect, withRouter } from "react-router-dom";
import { resetSearchFilter } from "../../actions/components/searchFilterActions";
import { getAllWords } from "../../actions/HTTP-requests/getActions";
import { clearFilteredList } from "../../actions/components/searchFilterActions";
import uuid from "uuid";
import PageTemplate from "../../components/PageTemplate";
import SearchFilter from "../../components/SearchFilter";
import Pagination from "../../components/Pagination";

class Dictionary extends Component {
  state = {
    pageOfItems: [],

    matchedObj: {},
    searchMatch: false,
    searchValue: "",
    toggleFilter: false
  };

  componentDidMount() {
    this.props.getAllWords();
  }

  componentWillUnmount() {
    this.props.clearFilteredList();
  }

  handleReset = () => this.props.resetSearchFilter();

  updatePaginatedList = pageOfItems => this.setState({ pageOfItems });

  updateMatchedObj = (obj, bool) => {
    return this.setState(
      {
        matchedObj: obj
      },
      () => {
        return this.setState({
          searchMatch: bool
        });
      }
    );
  };

  updateSearchValue = value => this.setState({ searchValue: value });
  updateToggleFilter = value => this.setState({ toggleFilter: value });

  render() {
    const { filteredList, match, words } = this.props;

    const { searchMatch, searchValue } = this.state;

    if (searchMatch) {
      return (
        <Redirect
          to={{
            pathname: `${match.path}/view/${encodeURIComponent(
              searchValue.toLowerCase()
            )}`,
            state: { spelling: searchValue }
          }}
        />
      );
    }

    if (!words) {
      return (
        <PageTemplate
          title="Dictionary Management"
          pageDesc="The dictionary allows you to create new words, modify existing
        words, and delete words. To delete or modify an existing word,
        search for and click on the word you want to manage."
          primaryBTN={{
            path: `${match.path}/add`,
            text: "Add Word"
          }}
        >
          <div className="bold--md mt-25">No results found</div>
        </PageTemplate>
      );
    }

    return (
      <PageTemplate
        title="Dictionary Management"
        pageDesc="The dictionary allows you to create new words, modify existing
        words, and delete words. To delete or modify an existing word,
        search for and click on the word you want to manage."
        primaryBTN={{
          path: `${match.path}/add`,
          text: "Add Word"
        }}
      >
        <Link className="secondary-btn bold--md mb-25" to={`${match.path}/bulk`} style={{ display: "inline-block" }}>
          Bulk Import
        </Link>
        <SearchFilter
          alphabeticalKey="spelling"
          keyName="spelling"
          lang="de"
          list={words}
          placeholder="Search dictionary for..."
          posKey="pos"
          selectedFilters={["AlphabeticalFilter", "POSFilter"]}
          searchValue={this.state.searchValue}
          toggleFilter={this.state.toggleFilter}
          updateMatchedObj={this.updateMatchedObj}
          updateSearchValue={this.updateSearchValue}
          updateToggleFilter={this.updateToggleFilter}
        />

        <div className="mt-25 bold--md">
          {filteredList.length ? (
            `            ${filteredList.length} 
            ${filteredList.length === 1 ? "Result found" : "Results found"}`
          ) : words.length ? (
            "No results"
          ) : (
            <div className="loader">Loading...</div>
          )}
        </div>
        <div className="wordlist__container">
          {this.state.pageOfItems.map((word, index) => (
            <div className="wordlist__item" key={uuid()}>
              <Link
                lang="de"
                className="secondary-btn bold--md"
                to={{
                  pathname: `${match.path}/view/${encodeURIComponent(
                    word.spelling
                  )}`,
                  state: { spelling: word.spelling }
                }}
              >
                {word.spelling}
              </Link>
            </div>
          ))}
        </div>

        <Pagination
          list={filteredList}
          handleResult={this.updatePaginatedList}
        />
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  filteredList: state.searchFilter.filteredList,
  words: state.get.allWords
});

const mapDispatchToProps = dispatch => ({
  getAllWords: () => dispatch(getAllWords()),
  resetSearchFilter: () => dispatch(resetSearchFilter()),
  clearFilteredList: () => dispatch(clearFilteredList())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(Dictionary)
);
