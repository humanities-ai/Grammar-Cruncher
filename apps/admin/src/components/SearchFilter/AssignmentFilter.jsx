import React from "react";
import { connect } from "react-redux";
import {
  addAssignmentFilter,
  removeAssignmentFilter
} from "../../actions/components/searchFilterActions";
import uuid from "uuid";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PropTypes from "prop-types";

const AssignmentFilter = props => {
  const {
    addAssignmentFilter,
    appliedFilters,
    bodyID,
    controlFilter,
    controlFilterToggle,
    headingID,
    name,
    removeAssignmentFilter,
    toggleValue,
    values
  } = props;

  const handleAppliedFilter = filter => {
    if (appliedFilters.includes(filter)) {
      return removeAssignmentFilter().then(() => controlFilter());
    }
    return addAssignmentFilter(filter).then(() => controlFilter());
  };

  return (
    <div key={uuid()}>
      <hr className="filter__hr" />
      <dt role="heading" className="filter__category">
        <button
          aria-controls={bodyID}
          aria-expanded={toggleValue}
          className="filter__accordion-btn"
          id={headingID}
          onClick={() => controlFilterToggle("AssignmentFilter")}
        >
          {toggleValue && <FontAwesomeIcon className="mr-15" icon="times" />}
          {!toggleValue && <FontAwesomeIcon className="mr-15" icon="plus" />}
          <span className="bold--md">{name}</span>
        </button>
      </dt>
      {toggleValue && (
        <dd
          aria-labelledby={headingID}
          className="filter__btn-container"
          id={bodyID}
        >
          {values.map(filter => (
            <button
              aria-pressed={appliedFilters.includes(filter)}
              className={`
                filter-btn
                bold--sm
                mr-15
                mt-15
                ${appliedFilters.includes(filter) && "filter-btn--selected"}
              `}
              key={uuid()}
              onClick={() => handleAppliedFilter(filter)}
            >
              {filter}
            </button>
          ))}
        </dd>
      )}
    </div>
  );
};

AssignmentFilter.propTypes = {
  controlFilter: PropTypes.func.isRequired,
  controlFilterToggle: PropTypes.func.isRequired,
  toggleValue: PropTypes.bool.isRequired
};

const mapStateToProps = state => ({
  appliedFilters: state.searchFilter.AssignmentFilter.appliedFilters,
  bodyID: state.searchFilter.AssignmentFilter.bodyID,
  headingID: state.searchFilter.AssignmentFilter.headingID,
  name: state.searchFilter.AssignmentFilter.name,
  values: state.searchFilter.AssignmentFilter.values
});

const mapDispatchToProps = dispatch => ({
  addAssignmentFilter: async value => dispatch(addAssignmentFilter(value)),
  removeAssignmentFilter: async () => dispatch(removeAssignmentFilter())
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(AssignmentFilter);
