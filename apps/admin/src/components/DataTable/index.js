import React, { Component } from "react";
import uuid from "uuid";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { capitalizeFirstLetter } from "../../utils/stringUtils";
import PropTypes from "prop-types";

// R12: the delete that is waiting for its refetch. Module-level because the page may
// drop the table (an empty list) and mount a new one when the refetch lands.
let pendingDelete = null;
const PENDING_MS = 30000;
// The 30 s window runs from the user's last click or key press in the confirm dialog,
// not from when it opened: a confirmation read slowly (a screen reader) is still a
// confirmation. The confirm click is such an interaction, so the window restarts when
// it lands. Interaction outside the dialog leaves the window alone, so it ends 30 s
// after the dialog closed (N1: refreshing on every interaction kept a record alive for
// ever). Interaction outside it does not drop the record either: react-modal returns
// focus to the row's Delete button while the DELETE is in flight, and a key press there
// is not a cancel (N1 review, R1). A cancel is: the page calls cancelPendingDelete().
const touchPending = event => {
  if (!pendingDelete) return;
  const target = event && event.target;
  if (target && target.closest && target.closest(".ReactModal__Content")) {
    pendingDelete.at = Date.now();
  }
};

// The page's confirm dialog closed without deleting (Cancel, Escape, overlay click, or
// an "in use" alert): nothing is waiting for a refetch, so a later list change that
// hides the row must not move focus as if it had been deleted (N1).
export const cancelPendingDelete = () => {
  pendingDelete = null;
};
if (typeof document !== "undefined") {
  document.addEventListener("click", touchPending, true);
  document.addEventListener("keydown", touchPending, true);
}
const CONTROLS = "a[href], button, input, select, textarea";

const rowKey = (row, index) =>
  row.id !== undefined && row.id !== null ? String(row.id) : `row-${index}`;

const isVisible = el => el.getClientRects().length > 0;

// Focus is "lost" when it is on <body>, inside this table (its DOM is going away),
// or in the modal that just closed. Anywhere else, the user has moved on: leave it.
const focusIsLost = within => {
  const active = document.activeElement;
  return (
    !active ||
    active === document.body ||
    within.some(el => el && el.contains(active)) ||
    !!active.closest(".ReactModal__Content") ||
    // Alert focuses its own region on every message (T13 removes that); not the user moving on.
    active.id === "alertmsg"
  );
};

// The page h1 (components/Header) is not focusable by itself.
const focusHeading = () => {
  const h1 = document.querySelector("h1");
  if (!h1) return;
  if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1");
  h1.focus();
};

// A column is a header string (the row key and the visible name) or
// { key, label, lang }: `lang` marks the language of that column's cells.
const toColumn = header =>
  typeof header === "string" ? { key: header } : header;

class DataTable extends Component {
  state = {
    captionID: uuid(),
    selectAllID: uuid(),
    tabindex: null,
    titleID: uuid()
  };

  container = React.createRef();
  list = React.createRef();

  componentDidMount() {
    const { scrollWidth, clientWidth } = this.container.current;
    const scrollable = scrollWidth > clientWidth;

    this.setState({ tabindex: scrollable ? "0" : null });
    this.restoreFocus();
  }

  componentDidUpdate(prevProps) {
    if (prevProps.rows !== this.props.rows) this.restoreFocus();
  }

  componentWillUnmount() {
    const pending = pendingDelete;
    if (!pending || pending.owner !== this) return;
    // The page dropped the table (its list went empty): nothing follows the deleted row.
    pending.owner = null;
    setTimeout(() => {
      if (pendingDelete === pending && focusIsLost([])) {
        pendingDelete = null;
        focusHeading();
      }
    }, 0);
  }

  handleDelete = (row, index) => {
    const { rows, controlDeleteRow } = this.props;
    pendingDelete = {
      owner: this,
      key: rowKey(row, index),
      keys: rows.map(rowKey),
      at: Date.now()
    };
    return controlDeleteRow(row, index);
  };

  // R12: after a confirmed delete and the refetch, focus goes to the next row's first
  // control, else the previous row's, else the page h1. Rows are keyed by id so the
  // deleted row's DOM goes away instead of being reused by its neighbour.
  restoreFocus() {
    const pending = pendingDelete;
    if (!pending || Date.now() - pending.at > PENDING_MS) return;
    const keys = this.props.rows.map(rowKey);
    if (keys.includes(pending.key)) return;
    if (pending.owner !== this && !keys.some(k => pending.keys.includes(k))) {
      return;
    }
    const gone = pending.keys.indexOf(pending.key);
    const successor =
      pending.keys.slice(gone + 1).find(k => keys.includes(k)) ||
      pending.keys
        .slice(0, gone)
        .reverse()
        .find(k => keys.includes(k));

    pendingDelete = null;
    const roots = [this.container.current, this.list.current];
    const move = () => {
      if (!focusIsLost(roots)) return;
      if (successor === undefined) return focusHeading();
      let row = null;
      roots.forEach(root => {
        if (!root || row) return;
        row = Array.from(root.querySelectorAll("[data-row-key]")).find(
          el => el.getAttribute("data-row-key") === successor && isVisible(el)
        );
      });
      const control = row && row.querySelector(CONTROLS);
      if (control) control.focus();
      else focusHeading();
    };
    move();
    setTimeout(move, 0);
  }

  render() {
    const {
      caption,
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

    const columns = headers.map(toColumn);
    // R16: a row control's name is "<Verb> row: <item>", the item being the row's
    // display (first) column. The verb is the control's own visible label.
    const item = row => {
      const value = columns.length ? row[columns[0].key] : "";
      return value === undefined || value === null ? "" : String(value);
    };
    const nameOf = (verb, row) => `${verb} row: ${item(row)}`;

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
          aria-labelledby={title ? this.state.titleID : undefined}
          className="datatable"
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
                      scope="col"
                    >
                      <input
                        aria-labelledby={`${this.state.selectAllID}-label`}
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
                        id={`${this.state.selectAllID}-label`}
                      >
                        <span className="hidden">Select all</span>
                      </label>
                    </th>
                  )}
                  {!this.props.selectAll && (
                    <th
                      className="datatable__header datatable__cell"
                      scope="col"
                    >
                      Select
                    </th>
                  )}
                </React.Fragment>
              )}
              {columns.map((column, index) => (
                <th
                  aria-sort={sortedCol === column.key ? sortDirection : "none"}
                  className={`
                    datatable__header datatable__cell
                    ${index === 0 && "datatable__first-field"}
                  `}
                  key={index}
                  scope="col"
                >
                  <button
                    type="button"
                    className="datatable__sort-btn"
                    onClick={() => controlRowSort(column.key)}
                  >
                    {capitalizeFirstLetter(column.label || column.key)}
                    {sortedCol !== column.key ? (
                      <FontAwesomeIcon className="ml-5" icon="sort" />
                    ) : sortDirection === "ascending" ? (
                      <FontAwesomeIcon className="ml-5" icon="sort-up" />
                    ) : (
                      <FontAwesomeIcon className="ml-5" icon="sort-down" />
                    )}
                  </button>
                </th>
              ))}
              {addOns.includes("preview") && (
                <th className="datatable__header datatable__cell" scope="col">
                  {previewLabel}
                </th>
              )}
              {addOns.includes("config") && (
                <th className="datatable__header datatable__cell" scope="col">
                  {configLabel}
                </th>
              )}
              {addOns.includes("edit") && (
                <th className="datatable__header datatable__cell" scope="col">
                  {editLabel}
                </th>
              )}
              {addOns.includes("delete") && (
                <th className="datatable__header datatable__cell" scope="col">
                  {deleteLabel}
                </th>
              )}
            </tr>
            {rows.map((row, index) => (
              <tr
                className="datatable__row"
                data-row-key={rowKey(row, index)}
                key={rowKey(row, index)}
              >
                {addOns.includes("select") && (
                  <td className="datatable__cell">
                    <input
                      aria-labelledby={`${row.id}-label`}
                      checked={selectedRows.includes(row.id)}
                      id={row.id}
                      name="select-row"
                      onChange={() => controlRowSelection(row.id)}
                      type="checkbox"
                      value="Select row"
                    />
                    <label
                      className="label--checkbox"
                      htmlFor={row.id}
                      id={`${row.id}-label`}
                    >
                      <span className="hidden">{nameOf("Select", row)}</span>
                    </label>
                  </td>
                )}
                {columns.map((column, index) => (
                  <td className="datatable__cell" key={index} lang={column.lang}>
                    {row[column.key]}
                  </td>
                ))}
                {addOns.includes("preview") && (
                  <td className="datatable__cell datatable__addon-container">
                    <button
                      type="button"
                      aria-label={nameOf(previewLabel, row)}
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
                      aria-label={nameOf(configLabel, row)}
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
                      aria-label={nameOf(editLabel, row)}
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
                      aria-label={nameOf(deleteLabel, row)}
                      className="datatable__delete-btn"
                      onClick={() => this.handleDelete(row, index)}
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

    // Mobile version of data table. Its ids end in "-m" so they never repeat the
    // desktop table's (both layouts are in the DOM; CSS shows one).
    const mobile = (
      <div className="list-container" ref={this.list}>
        <div className="bold--lg">{title}</div>
        <div className="bold--md">{caption}</div>
        {addOns.includes("select") && (
          <React.Fragment>
            <input
              aria-labelledby={`${this.state.selectAllID}-m-label`}
              checked={selectAllChecked}
              id={`${this.state.selectAllID}-m`}
              name="select-all"
              onChange={controlSelectAll}
              type="checkbox"
              value="Select all"
            />
            <label
              className="label--checkbox mt-15"
              htmlFor={`${this.state.selectAllID}-m`}
              id={`${this.state.selectAllID}-m-label`}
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
            data-row-key={rowKey(row, index)}
            key={rowKey(row, index)}
          >
            {addOns.includes("select") && (
              <div className="datalist-card__header">
                <input
                  aria-labelledby={`${row.id}-m-label`}
                  checked={selectedRows.includes(row.id)}
                  id={`${row.id}-m`}
                  name="select-row"
                  onChange={() => controlRowSelection(row.id)}
                  type="checkbox"
                  value="Select row"
                />
                <label
                  className="label--checkbox"
                  htmlFor={`${row.id}-m`}
                  id={`${row.id}-m-label`}
                >
                  <span>Select row</span>
                  <span className="hidden">: {item(row)}</span>
                </label>
              </div>
            )}
            <div className="datalist-card__body">
              <dl>
                {columns.map((column, index) => (
                  <React.Fragment key={index}>
                    <dt className="bold--md">{column.label || column.key}</dt>
                    <dd className="reg--sm" lang={column.lang}>
                      {row[column.key]}
                    </dd>
                  </React.Fragment>
                ))}
              </dl>
              {addOns.includes("preview") && (
                <button
                  type="button"
                  aria-label={nameOf(previewLabel, row)}
                  className="secondary-btn full-width mt-25 bold--md"
                  onClick={() => controlPreviewRow(row, index)}
                >
                  {previewLabel}
                </button>
              )}
              {addOns.includes("config") && (
                <button
                  type="button"
                  aria-label={nameOf(configLabel, row)}
                  className="secondary-btn full-width mt-25 bold--md"
                  onClick={() => controlConfigRow(row, index)}
                >
                  {configLabel}
                </button>
              )}
              {addOns.includes("edit") && (
                <button
                  type="button"
                  aria-label={nameOf(editLabel, row)}
                  className="secondary-btn full-width mt-25 bold--md"
                  onClick={() => controlEditRow(row, index)}
                >
                  {editLabel}
                </button>
              )}
              {addOns.includes("delete") && (
                <button
                  type="button"
                  aria-label={nameOf(deleteLabel, row)}
                  className="negative-btn--low-contrast full-width mt-25 bold--md"
                  onClick={() => this.handleDelete(row, index)}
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
