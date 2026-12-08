import React, { Component } from "react";
import { connect } from "react-redux";
import {
  clearFilteredList,
  resetSearchFilter,
  updateFilteredList
} from "../../actions/components/searchFilterActions";
import {
  alphabeticalFilter,
  classFilter,
  dateFilter,
  findMatch,
  publishCheck,
  typeCheck
} from "../../utils/searchFilterUtils";
import { compareArr } from "../../utils/arrUtils";
import { announce } from "../../utils/announcer";
import SearchFilterView from "./SearchFilterView";
import PropTypes from "prop-types";

// TODO: update prop types
// TODO: update doc's
// TODO: update dictionary modal and assignments
// TODO: clean up

class SearchFilter extends Component {
  componentWillUnmount() {
    this.props.resetSearchFilter();
  }

  handleSearch = (e, reset = false) => {
    const {
      keyName,
      list,
      resetSearchFilter,
      searchValue,
      updateMatchedObj,
      updateFilteredList,
      updateToggleFilter 
    } = this.props;

    if (!searchValue.length || reset) {
      updateFilteredList(list);
      return updateMatchedObj({}, false);
    }

    const searchObj = findMatch(keyName, list, searchValue);

    resetSearchFilter();
    updateToggleFilter(false);

    if (searchObj.match) {
      announce("1 result");
      updateFilteredList([searchObj.result])
      return updateMatchedObj(searchObj.result, true);
    } else {
      const found = searchObj.result.length;
      announce(
        found === 0
          ? "No results"
          : `${found} ${found === 1 ? "result" : "results"}`
      );
      updateFilteredList(searchObj.result);
      return updateMatchedObj({}, false);
    }
  };

  handleFilter = () => {
    const {
      alphabeticalKey,
      list,
      posKey,
      selectedFilters,
      updateFilteredList,
      updateMatchedObj,
      updateSearchValue,
      vocabFilter
    } = this.props;
    let tempList = list;

    selectedFilters.forEach(filter => {
      const appliedFilters = this.props[filter].appliedFilters;
      if (appliedFilters.length) {
        switch (filter) {
          case "POSFilter":
            // A word's `pos` is a string on some backends (the mock) and an array on others;
            // compareArr only reads arrays.
            return (tempList = tempList.filter(
              item =>
                compareArr(
                  appliedFilters,
                  [{ [posKey]: [].concat(item[posKey]) }],
                  posKey
                ).length > 0
            ));
          case "AlphabeticalFilter":
            return (tempList = alphabeticalFilter(
              appliedFilters[0],
              tempList,
              alphabeticalKey
            ));
          case "ClassFilter":
            return (tempList = classFilter(
              this.props.ClassFilter.courseSearchObj,
              this.props.ClassFilter.moduleSearchObj,
              this.props.ClassFilter.sectionSearchObj,
              tempList,
              vocabFilter
            ));
          case "DateFilter":
            return (tempList = dateFilter(
              this.props.startDateKey,
              this.props.endDateKey,
              this.props.DateFilter.startDate,
              this.props.DateFilter.endDate,
              tempList
            ));
          case "AssignmentFilter":
            return (tempList = typeCheck(
              tempList,
              this.props.assignmentKey,
              this.props.AssignmentFilter.appliedFilters
            ));
          case "GradeFilter":
            return (tempList = typeCheck(
              tempList,
              this.props.gradeKey,
              this.props.GradeFilter.appliedFilters
            ));
          case "PublishedFilter":
            return (tempList = publishCheck(
              tempList,
              this.props.publishedKey,
              this.props.PublishedFilter.appliedFilters
            ));
          default:
            return null;
        }
      }
    });

    updateSearchValue("");
    updateMatchedObj({}, false);
    return updateFilteredList(tempList);
  };

  render() {
    return (
      <SearchFilterView
        controlFilter={this.handleFilter}
        controlSearch={this.handleSearch}
        {...this.props}
      />
    );
  }
}

SearchFilter.defaultProps = {
  lang: "en"
};

SearchFilter.propTypes = {
  alphabeticalKey: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("AlphabeticalFilter")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need object key value for Alphabetical filter. Use 'alphabeticalKey' prop."
        );
      }

      if (typeof props[propName] != "string") {
        return new Error(
          "Object key value for alphabeticalKey should be a String"
        );
      }
    }
  },
  assignmentKey: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("AssignmentFilter")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need object key value for Assignment filter. Use 'assignmentKey' prop."
        );
      }

      if (typeof props[propName] != "string") {
        return new Error(
          "Object key value for assignmentKey should be a String"
        );
      }
    }
  },
  courses: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("ClassFilter")) {
      if (props[propName] === undefined) {
        return new Error("Need list of courses. Use the 'courses' prop");
      }

      if (!Array.isArray(props[propName])) {
        return new Error("courses should be an array");
      }
    }
  },
  endDateKey: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("DateFilter")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need object end date key value for date filter. Use 'endDateKey' prop."
        );
      }

      if (typeof props[propName] != "string") {
        return new Error("Object key value for endDateKey should be a String");
      }
    }
  },
  gradeKey: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("GradeFilter")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need object key value for grade filter. Use 'gradeKey' prop."
        );
      }

      if (typeof props[propName] != "string") {
        return new Error("Object key value for gradeKey should be a String");
      }
    }
  },
  keyName: PropTypes.string.isRequired,
  lang: PropTypes.string,
  list: PropTypes.array.isRequired,
  placeholder: PropTypes.string.isRequired,
  posKey: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("POSFilter")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need object key value for Part of Speech filter. Use 'posKey' prop."
        );
      }

      if (typeof props[propName] != "string") {
        return new Error("Object key value for posKey should be a String");
      }
    }
  },
  publishedKey: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("PublishedFilter")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need object key value for published filter. Use 'publishedKey' prop."
        );
      }

      if (typeof props[propName] != "string") {
        return new Error(
          "Object key value for publishedKey should be a String"
        );
      }
    }
  },
  searchValue: PropTypes.string.isRequired,
  selectedClassFilters: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("ClassFilter")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need to specify which class filters you would like to use ('course', 'module', and/or 'section'). Use the 'selectedClassFilters' prop"
        );
      }

      if (!Array.isArray(props[propName])) {
        return new Error("selectedClassFilters should be an array");
      } else {
        const acceptedValues = ["course", "module", "section"];
        const match = props[propName].every(item =>
          acceptedValues.includes(item)
        );

        if (!match) {
          return new Error(
            "SelectedClassFilters should only contain 'course', 'module', and/or 'section'"
          );
        }
      }
    }
  },
  selectedFilters: PropTypes.arrayOf(
    PropTypes.oneOf([
      "AlphabeticalFilter",
      "AssignmentFilter",
      "ClassFilter",
      "DateFilter",
      "POSFilter",
      "PublishedFilter",
      "GradeFilter"
    ])
  ).isRequired,
  startDateKey: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("DateFilter")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need object start date key value for date filter. Use 'startDateKey' prop."
        );
      }

      if (typeof props[propName] != "string") {
        return new Error(
          "Object key value for startDateKey should be a String"
        );
      }
    }
  },
  toggleFilter: PropTypes.bool.isRequired,
  updateMatchedObj: PropTypes.func.isRequired,
  updateSearchValue: PropTypes.func.isRequired,
  updateToggleFilter: PropTypes.func.isRequired,
  vocabFilter: function(props, propName, componentName) {
    if (props["selectedFilters"].includes("ClassFilter")) {
      if (props[propName] === undefined) {
        return new Error("Need boolean for vocab. Use the 'vocab' prop");
      }

      if (typeof props[propName] != "boolean") {
        return new Error("vocab should be a boolean");
      }
    }
  }
};

const mapStateToProps = state => ({
  AlphabeticalFilter: state.searchFilter.AlphabeticalFilter,
  AssignmentFilter: state.searchFilter.AssignmentFilter,
  ClassFilter: state.searchFilter.ClassFilter,
  DateFilter: state.searchFilter.DateFilter,
  GradeFilter: state.searchFilter.GradeFilter,
  POSFilter: state.searchFilter.POSFilter,
  PublishedFilter: state.searchFilter.PublishedFilter,
});

const mapDispatchToProps = dispatch => ({
  clearFilteredList: () => dispatch(clearFilteredList()),
  resetSearchFilter: () => dispatch(resetSearchFilter()),
  updateFilteredList: value => dispatch(updateFilteredList(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(SearchFilter);
