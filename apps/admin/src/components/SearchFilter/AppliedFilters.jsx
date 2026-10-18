import React from "react";
import { connect } from "react-redux";
import {
  removeAlphabeticalFilter,
  removeAssignmentFilter,
  removeGradeFilter,
  removePOSFilter,
  removePublishedFilter,
  resetSearchFilter,
  routeRemoveClassFilter,
  routeRemoveDateFilter
} from "../../actions/components/searchFilterActions";
import uuid from "uuid";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PropTypes from "prop-types";

const Button = props =>
  props.filter.appliedFilters.map(appliedFilter => (
    <button
      className="filter-btn--applied bold--sm mr-15 mt-15"
      key={uuid()}
      onClick={() =>
        props.removeFilter(appliedFilter).then(() => props.controlFilter())
      }
    >
      {appliedFilter}
      <FontAwesomeIcon className="ml-15" icon="times-circle" size="sm" />
    </button>
  ));

const AppliedFilters = props => {

  const { 
    controlFilter,
    removeAlphabeticalFilter,
    removeAssignmentFilter,
    removeGradeFilter,
    removePOSFilter,
    removePublishedFilter,
    resetSearchFilter,
    routeRemoveClassFilter,
    routeRemoveDateFilter,
    selectedFilters
  } = props;

  const empty = selectedFilters.every(filter =>
    props[filter].appliedFilters.length === 0 ? true : false
  );

  if (selectedFilters === undefined || empty) {
    return null;
  }

  return (
    <div className="card shadow--small block mt-25">
      <p className="bold--md">Applied Filters:</p>
      {selectedFilters.map(filter => {
        switch (filter) {
          case "AlphabeticalFilter":
            return (
              <Button
                key={uuid()}
                filter={props[filter]}
                removeFilter={removeAlphabeticalFilter}
                controlFilter={controlFilter}
              />
            );
          case "AssignmentFilter":
            return (
              <Button
                key={uuid()}
                filter={props[filter]}
                removeFilter={removeAssignmentFilter}
                controlFilter={controlFilter}
              />
            );
          case "ClassFilter":
            return (
              <Button
                key={uuid()}
                filter={props[filter]}
                removeFilter={routeRemoveClassFilter}
                controlFilter={controlFilter}
              />
            );
          case "DateFilter":
            return (
              <Button
                key={uuid()}
                filter={props[filter]}
                removeFilter={routeRemoveDateFilter}
                controlFilter={controlFilter}
              />
            );
          case "GradeFilter":
            return (
              <Button
                key={uuid()}
                filter={props[filter]}
                removeFilter={removeGradeFilter}
                controlFilter={controlFilter}
              />
            );
          case "POSFilter":
            return (
              <Button
                key={uuid()}
                filter={props[filter]}
                removeFilter={removePOSFilter}
                controlFilter={controlFilter}
              />
            );
          case "PublishedFilter":
            return (
              <Button
                key={uuid()}
                filter={props[filter]}
                removeFilter={removePublishedFilter}
                controlFilter={controlFilter}
              />
            );
          default:
            return null;
        }
      })}
      <button
        className="filter-btn--applied-clear-all bold--sm mr-15 mt-15"
        onClick={() => resetSearchFilter().then(() => controlFilter())}
      >
        Clear All
        <FontAwesomeIcon className="ml-15" icon="times-circle" size="sm" />
      </button>
    </div>
  );
}

AppliedFilters.propTypes = {
  controlFilter: PropTypes.func.isRequired,
  selectedFilters: PropTypes.array.isRequired
};

const mapStateToProps = state => ({
  AlphabeticalFilter: state.searchFilter.AlphabeticalFilter,
  AssignmentFilter: state.searchFilter.AssignmentFilter,
  ClassFilter: state.searchFilter.ClassFilter,
  DateFilter: state.searchFilter.DateFilter,
  GradeFilter: state.searchFilter.GradeFilter,
  POSFilter: state.searchFilter.POSFilter,
  PublishedFilter: state.searchFilter.PublishedFilter
});

const mapDispatchToProps = dispatch => ({
  removeAlphabeticalFilter: async value => dispatch(removeAlphabeticalFilter(value)),
  removeAssignmentFilter: async value => dispatch(removeAssignmentFilter(value)),
  removeGradeFilter: async value => dispatch(removeGradeFilter(value)),
  removePOSFilter: async value => dispatch(removePOSFilter(value)),
  removePublishedFilter: async value => dispatch(removePublishedFilter(value)),
  resetSearchFilter: async () => dispatch(resetSearchFilter()),
  routeRemoveClassFilter: async value => dispatch(routeRemoveClassFilter(value)),
  routeRemoveDateFilter: async value => dispatch(routeRemoveDateFilter(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(AppliedFilters);