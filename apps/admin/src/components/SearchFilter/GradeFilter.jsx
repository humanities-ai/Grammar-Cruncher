import React from "react";
import { connect } from "react-redux";
import {
  addGradeFilter,
  removeGradeFilter
} from "../../actions/components/searchFilterActions";
import uuid from "uuid";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PropTypes from "prop-types";

const GradeFilter = props => {
  const {
    addGradeFilter,
    appliedFilters,
    bodyID,
    controlFilter,
    controlFilterToggle,
    headingID,
    name,
    removeGradeFilter,
    toggleValue,
    values
  } = props;

  const handleAppliedFilter = filter => {
    if (appliedFilters.includes(filter)) {
      return removeGradeFilter().then(() => controlFilter());
    }
    return addGradeFilter(filter).then(() => controlFilter());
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
          onClick={() => controlFilterToggle("GradeFilter")}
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

GradeFilter.propTypes = {
  controlFilter: PropTypes.func.isRequired,
  controlFilterToggle: PropTypes.func.isRequired,
  toggleValue: PropTypes.bool.isRequired
};

const mapStateToProps = state => ({
  appliedFilters: state.searchFilter.GradeFilter.appliedFilters,
  bodyID: state.searchFilter.GradeFilter.bodyID,
  headingID: state.searchFilter.GradeFilter.headingID,
  name: state.searchFilter.GradeFilter.name,
  values: state.searchFilter.GradeFilter.values
});

const mapDispatchToProps = dispatch => ({
  addGradeFilter: async value => dispatch(addGradeFilter(value)),
  removeGradeFilter: async () => dispatch(removeGradeFilter())
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(GradeFilter);
