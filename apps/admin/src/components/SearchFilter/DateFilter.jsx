import React, { Component } from "react";
import { connect } from "react-redux";
import DatePicker from "../DatePicker";
import PropTypes from "prop-types";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  endDateAddAppliedFilter,
  endDateRemoveAppliedFilter,
  startDateAddAppliedFilter,
  startDateRemoveAppliedFilter,
  updateEndDate,
  updateStartDate
} from "../../actions/components/searchFilterActions";
import uuid from "uuid";

class DateFilter extends Component {
  state = {
    endDate: null,
    key: uuid()
  };

  handleEndDate = date => {
    const { controlFilter } = this.props;
    if (date) {
      this.props.endDateAddAppliedFilter(
        `End Date: ${date.format("MM/DD/YYYY")}`
      );
    } else {
      this.props.endDateRemoveAppliedFilter();
    }
    return this.props.updateEndDate(date).then(() => controlFilter());
  };

  handleStartDate = date => {
    const { controlFilter } = this.props;
    if (date) {
      this.props.startDateAddAppliedFilter(
        `Start Date: ${date.format("MM/DD/YYYY")}`
      );
    } else {
      this.props.startDateRemoveAppliedFilter();
    }
    return this.props.updateStartDate(date).then(() => controlFilter());
  };

  render() {
    const {
      controlFilterToggle,
      bodyID,
      endDate,
      headingID,
      key,
      name,
      startDate,
      toggleValue
    } = this.props;

    return (
      <div key={key}>
        <hr className="filter__hr" />
        <dt role="heading" aria-level="3" className="filter__category">
          <button
            aria-controls={bodyID}
            aria-expanded={toggleValue}
            className="filter__accordion-btn"
            id={headingID}
            onClick={() => controlFilterToggle("DateFilter")}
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
            <DatePicker
              startDate={startDate}
              endDate={endDate}
              controlEndDate={this.handleEndDate}
              controlStartDate={this.handleStartDate}
            />
          </dd>
        )}
      </div>
    );
  }
}

DateFilter.propTypes = {
  controlFilter: PropTypes.func.isRequired,
  controlFilterToggle: PropTypes.func.isRequired,
  toggleValue: PropTypes.bool.isRequired
};

const mapStateToProps = state => ({
  bodyID: state.searchFilter.DateFilter.bodyID,
  endDate: state.searchFilter.DateFilter.endDate,
  headingID: state.searchFilter.DateFilter.headingID,
  name: state.searchFilter.DateFilter.name,
  startDate: state.searchFilter.DateFilter.startDate
});

const mapDispatchToProps = dispatch => ({
  endDateAddAppliedFilter: value => dispatch(endDateAddAppliedFilter(value)),
  endDateRemoveAppliedFilter: () => dispatch(endDateRemoveAppliedFilter()),
  startDateAddAppliedFilter: value =>
    dispatch(startDateAddAppliedFilter(value)),
  startDateRemoveAppliedFilter: value =>
    dispatch(startDateRemoveAppliedFilter(value)),
  updateEndDate: async value => dispatch(updateEndDate(value)),
  updateStartDate: async value => dispatch(updateStartDate(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(DateFilter);
