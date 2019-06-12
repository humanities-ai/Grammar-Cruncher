import React, { Component } from "react";
import uuid from "uuid";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { capitalizeFirstLetter } from "../../utils/stringUtils";
import PropTypes from "prop-types";

class DataTable extends Component {
  state = {
    captionID: uuid(),
    selectAllID: uuid(),
    tabindex: null,
    titleID: uuid()
  };

  container = React.createRef();

  componentDidMount() {
    const { scrollWidth, clientWidth } = this.container.current;
    const scrollable = scrollWidth > clientWidth;

    this.setState({ tabindex: scrollable ? "0" : null });
  }

  render() {
    const {
      caption,
      controlDeleteRow,
      controlRowSelection,
      controlRowSort,
      controlPreviewRow,
      controlSelectAll,
      headers,
      rows,
      selectAllChecked,
      selectedRows,
      sortDirection,
      sortedCol,
      title,
      addOns,
      editLabel,
      controlEditRow,
      previewLabel,
      configLabel,
      deleteLabel,
      controlConfigRow
    } = this.props;

    const desktop = (
      <div
        aria-labelledby={this.state.captionID}
        className="table-container"
        ref={this.container}
        role="group"
        tabIndex={this.state.tabindex}
      >
        <div className="bold--lg mb-15" id={this.state.titleID}>
          {title}
        </div>
        <table
          aria-labelledby={this.state.titleID}
          className="datatable"
          role="grid"
        >
          <caption id={this.state.captionID}>
            {caption}
            {this.state.tabindex === "0" && (
              <div>
                <small>(scroll to see more)</small>
              </div>
            )}
          </caption>
          <tbody>
            <tr className="datatable__row bold--md">
              {addOns.includes("select") && (
                <React.Fragment>
                  {this.props.selectAll && (
                    <th
                      className="datatable__header datatable__cell"
                      role="columnheader"
                      scope="col"
                    >
                      <input
                        checked={selectAllChecked}
                        id={this.state.selectAllID}
                        name="select-all"
                        onChange={controlSelectAll}
                        type="checkbox"
                        value="Select all"
                      />
                      <label
                        className="label--checkbox"
                        htmlFor={this.state.selectAllID}
                      >
                        <span className="hidden">Select all</span>
                      </label>
                    </th>
                  )}
                  {!this.props.selectAll && (
                    <th
                      className="datatable__header datatable__cell"
                      role="columnheader"
                      scope="col"
                    >
                      Select
                    </th>
                  )}
                </React.Fragment>
              )}
              {headers.map((header, index) => (
                <th
                  aria-label={`sort by ${header} in ${
                    sortedCol === header ? sortDirection : "ascending"
                  } order`}
                  aria-sort={sortedCol === header ? sortDirection : "none"}
                  className={`
                    datatable__header datatable__cell
                    ${index === 0 && "datatable__first-field"}
                  `}
                  key={index}
                  role="columnheader"
                  scope="col"
                >
                  <button
                    type="button"
                    className="datatable__sort-btn"
                    onClick={() => controlRowSort(header)}
                  >
                    {capitalizeFirstLetter(header)}
                    {sortedCol !== header ? (
                      <FontAwesomeIcon className="ml-15" icon="sort" />
                    ) : sortDirection === "ascending" ? (
                      <FontAwesomeIcon className="ml-15" icon="sort-up" />
                    ) : (
                      <FontAwesomeIcon className="ml-15" icon="sort-down" />
                    )}
                  </button>
                </th>
              ))}
              {addOns.includes("preview") && (
                <th className="datatable__header datatable__cell">
                  {previewLabel}
                </th>
              )}
              {addOns.includes("config") && (
                <th className="datatable__header datatable__cell">
                  {configLabel}
                </th>
              )}
              {addOns.includes("edit") && (
                <th className="datatable__header datatable__cell">
                  {editLabel}
                </th>
              )}
              {addOns.includes("delete") && (
                <th className="datatable__header datatable__cell">
                  {deleteLabel}
                </th>
              )}
            </tr>
            {rows.map((row, index) => (
              <tr className="datatable__row" key={index}>
                {addOns.includes("select") && (
                  <td className="datatable__cell">
                    <input
                      checked={selectedRows.includes(row.id)}
                      id={row.id}
                      name="select-row"
                      onChange={() => controlRowSelection(row.id)}
                      type="checkbox"
                      value="Select row"
                    />
                    <label className="label--checkbox" htmlFor={row.id}>
                      <span className="hidden">Select Row</span>
                    </label>
                  </td>
                )}
                {headers.map((header, index) => (
                  <td className="datatable__cell" key={index}>
                    {row[header]}
                  </td>
                ))}
                {addOns.includes("preview") && (
                  <td className="datatable__cell datatable__addon-container">
                    <button
                      type="button"
                      aria-label="Config row"
                      className="datatable__addon-btn"
                      onClick={() => controlPreviewRow(row, index)}
                    >
                      <FontAwesomeIcon icon="eye" />
                    </button>
                  </td>
                )}
                {addOns.includes("config") && (
                  <td className="datatable__cell datatable__addon-container">
                    <button
                      type="button"
                      aria-label="Config row"
                      className="datatable__addon-btn"
                      onClick={() => controlConfigRow(row, index)}
                    >
                      <FontAwesomeIcon icon="cog" />
                    </button>
                  </td>
                )}
                {addOns.includes("edit") && (
                  <td className="datatable__cell datatable__addon-container">
                    <button
                      type="button"
                      aria-label="Edit row"
                      className="datatable__addon-btn"
                      onClick={() => controlEditRow(row, index)}
                    >
                      <FontAwesomeIcon icon="edit" />
                    </button>
                  </td>
                )}
                {addOns.includes("delete") && (
                  <td className="datatable__cell datatable__addon-container">
                    <button
                      type="button"
                      aria-label="Delete row"
                      className="datatable__delete-btn"
                      onClick={() => controlDeleteRow(row, index)}
                    >
                      <FontAwesomeIcon icon="trash-alt" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

    // Mobile version of data table
    const mobile = (
      <div className="list-container">
        <div className="bold--lg">{title}</div>
        <div className="bold--md">{caption}</div>
        {addOns.includes("select") && (
          <React.Fragment>
            <input
              checked={selectAllChecked}
              id={this.state.selectAllID}
              name="select-all"
              onChange={controlSelectAll}
              type="checkbox"
              value="Select all"
            />
            <label
              className="label--checkbox mt-15"
              htmlFor={this.state.selectAllID}
            >
              <span>Select all</span>
            </label>
          </React.Fragment>
        )}
        {rows.map((row, index) => (
          <div
            className={`
              datalist-card
              ${
                selectedRows && selectedRows.includes(row.id)
                  ? "shadow--large"
                  : "shadow--small"
              }
            `}
            key={index}
          >
            {addOns.includes("select") && (
              <div className="datalist-card__header">
                <input
                  checked={selectedRows.includes(row.id)}
                  id={row.id}
                  name="select-row"
                  onChange={() => controlRowSelection(row.id)}
                  type="checkbox"
                  value="Select row"
                />
                <label className="label--checkbox" htmlFor={row.id}>
                  <span>Select item</span>
                </label>
              </div>
            )}
            <div className="datalist-card__body">
              <dl>
                {headers.map((header, index) => (
                  <React.Fragment key={index}>
                    <dt className="bold--md">{header}</dt>
                    <dd className="reg--sm">{row[header]}</dd>
                  </React.Fragment>
                ))}
              </dl>
              {addOns.includes("preview") && (
                <button
                  type="button"
                  aria-label="Config row"
                  className="secondary-btn full-width mt-25 bold--md"
                  onClick={() => controlPreviewRow(row, index)}
                >
                  {previewLabel}
                </button>
              )}
              {addOns.includes("config") && (
                <button
                  type="button"
                  aria-label="Config row"
                  className="secondary-btn full-width mt-25 bold--md"
                  onClick={() => controlConfigRow(row, index)}
                >
                  {configLabel}
                </button>
              )}
              {addOns.includes("edit") && (
                <button
                  type="button"
                  aria-label="Edit row"
                  className="secondary-btn full-width mt-25 bold--md"
                  onClick={() => controlEditRow(row, index)}
                >
                  {editLabel}
                </button>
              )}
              {addOns.includes("delete") && (
                <button
                  type="button"
                  aria-label="Delete row"
                  className="negative-btn--low-contrast full-width mt-25 bold--md"
                  onClick={() => controlDeleteRow(row, index)}
                >
                  {deleteLabel}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    );

    return (
      <React.Fragment>
        {desktop}
        {mobile}
      </React.Fragment>
    );
  }
}

DataTable.defaultProps = {
  addOns: [],
  configLabel: "Config",
  deleteLabel: "Delete",
  editLabel: "Edit",
  previewLabel: "Preview"
};

DataTable.propTypes = {
  addOns: PropTypes.arrayOf(
    PropTypes.oneOf(["select", "config", "edit", "delete", "preview"])
  ).isRequired,
  caption: PropTypes.string,
  configLabel: PropTypes.string,
  previewLabel: PropTypes.string,
  controlConfigRow: function(props, propName, componentName) {
    if (props["addOns"].includes("config")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need function for config row option. Use 'controlConfigRow' prop."
        );
      }

      if (typeof props[propName] != "function") {
        return new Error(
          "prop type for controlConfigRow should be a function."
        );
      }
    }
  },
  controlDeleteRow: function(props, propName, componentName) {
    if (props["addOns"].includes("delete")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need function for delete row option. Use 'controlDeleteRow' prop."
        );
      }

      if (typeof props[propName] != "function") {
        return new Error(
          "prop type for controlDeleteRow should be a function."
        );
      }
    }
  },
  controlEditRow: function(props, propName, componentName) {
    if (props["addOns"].includes("edit")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need function for edit row option. Use 'controlEditRow' prop."
        );
      }

      if (typeof props[propName] != "function") {
        return new Error("prop type for controlEditRow should be a function.");
      }
    }
  },
  controlPreviewRow: function(props, propName, componentName) {
    if (props["addOns"].includes("preview")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need function for preview row option. Use 'controlPreviewRow' prop."
        );
      }

      if (typeof props[propName] != "function") {
        return new Error(
          "prop type for controlPreviewRow should be a function."
        );
      }
    }
  },
  controlRowSelection: function(props, propName, componentName) {
    if (props["addOns"].includes("select")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need function for select row option. Use 'controlRowSelection' prop."
        );
      }

      if (typeof props[propName] != "function") {
        return new Error(
          "prop type for controlRowSelection should be a function."
        );
      }
    }
  },
  controlRowSort: PropTypes.func.isRequired,
  controlSelectAll: function(props, propName, componentName) {
    if (props["selectAll"]) {
      if (props[propName] === undefined) {
        return new Error(
          "Need function for select all rows option. Use 'controlSelectAll' prop."
        );
      }

      if (typeof props[propName] != "function") {
        return new Error(
          "prop type for controlSelectAll should be a function."
        );
      }
    }
  },
  deleteLabel: PropTypes.string,
  editLabel: PropTypes.string,

  headers: PropTypes.array.isRequired,
  rows: PropTypes.array.isRequired,
  selectAll: PropTypes.bool,
  selectAllChecked: function(props, propName, componentName) {
    if (props["selectAll"]) {
      if (props[propName] === undefined) {
        return new Error(
          "Need boolean to determine if select all rows has been checked. Use 'selectAllChecked' prop."
        );
      }

      if (typeof props[propName] != "boolean") {
        return new Error("prop type for selectAllChecked should be a boolean.");
      }
    }
  },
  selectedRows: function(props, propName, componentName) {
    if (props["addOns"].includes("select")) {
      if (props[propName] === undefined) {
        return new Error(
          "Need array to determine which rows have been checked. Use 'selectedRows' prop."
        );
      }
    }
  },
  sortDirection: PropTypes.oneOf(["ascending", "descending", "none"])
    .isRequired,
  sortedCol: function(props, propName, componentName) {
    if (
      props["sortDirection"] === "ascending" ||
      props["sortDirection"] === "descending"
    ) {
      if (props[propName] === undefined) {
        return new Error("Need column to be sorted. Use 'sortedCol' prop.");
      }

      if (typeof props[propName] != "string") {
        return new Error("prop type for sortedCol should be a string");
      }
    }
  },
  title: PropTypes.string
};

export default DataTable;
