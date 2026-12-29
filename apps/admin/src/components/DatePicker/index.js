import React, { Component } from "react";
import moment from "moment";
import PropTypes from "prop-types";
import "react-dates/lib/css/_datepicker.css";
import { SingleDatePicker } from "react-dates";
import uuid from "uuid";

class DatePicker extends Component {
  state = {
    endInput: null,
    startInput: null,
    today: moment().format("MM/D/YYYY")
  };

  // Stable ids: each <label> points at its date input by id (react-dates puts the id on the input).
  startId = uuid();
  endId = uuid();

  handleEndDateFocus = ({ focused }) => {
    return this.setState({ endInput: focused });
  };

  handleEndDateRange = day => {
    const { startDate } = this.props;
    return startDate ? day.isBefore(startDate) : false;
  };

  handleStartDateFocus = ({ focused }) => {
    return this.setState({ startInput: focused });
  };

  handleStartDateRange = day => {
    const { endDate } = this.props;
    return endDate ? day.isAfter(endDate) : false;
  };

  render() {
    const { controlEndDate, controlStartDate, startDate, endDate } = this.props;
    const { endInput, startInput, today } = this.state;

    return (
      <div className="datepicker__container">
        <label className="datepicker__label" htmlFor={this.startId}>
          <div className="bold--md">Start Date:</div>
          <SingleDatePicker
            ariaLabel="Start Date"
            date={startDate}
            focused={startInput}
            id={this.startId}
            isOutsideRange={this.handleStartDateRange}
            onDateChange={controlStartDate}
            onFocusChange={this.handleStartDateFocus}
            numberOfMonths={1}
            placeholder={`e.g. ${today}`}
            showClearDate={true}
          />
        </label>

        <label className="datepicker__label" htmlFor={this.endId}>
          <div className="bold--md">End Date:</div>
          <SingleDatePicker
            ariaLabel="End Date"
            date={endDate}
            focused={endInput}
            id={this.endId}
            isOutsideRange={this.handleEndDateRange}
            onDateChange={controlEndDate}
            onFocusChange={this.handleEndDateFocus}
            numberOfMonths={1}
            placeholder={`e.g. ${today}`}
            showClearDate={true}
          />
        </label>
      </div>
    );
  }
}

DatePicker.propTypes = {
  controlEndDate: PropTypes.func.isRequired,
  controlStartDate: PropTypes.func.isRequired,
  endDate: PropTypes.object,
  startDate: PropTypes.object,
};

export default DatePicker;
