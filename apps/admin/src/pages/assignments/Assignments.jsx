import React, { Component } from "react";
import { connect } from "react-redux";
import {
  getAllAssignments,
  getAssignment,
  getAllCourses
} from "../../actions/HTTP-requests/getActions";
import { deleteAssignment } from "../../actions/HTTP-requests/deleteActions";
import { clearFilteredList } from "../../actions/components/searchFilterActions";
import { Redirect, withRouter } from "react-router-dom";
import moment from "moment";
import { sortDataTable } from "../../utils/dataTableUtils";
import DataTable, { cancelPendingDelete } from "../../components/DataTable";
import SearchFilter from "../../components/SearchFilter";
import Pagination from "../../components/Pagination";
import PageTemplate from "../../components/PageTemplate";
import ModalDialog from "../../components/ModalDialog";

class Assignments extends Component {
  state = {
    pageOfItems: [],
    sortedCol: "",
    sortDirection: "none",
    toggleMessageModal: false,
    modalLabel: "",
    message: "",
    messageModalType: "",
    name: "",
    id: "",

    matchedObj: {},
    searchMatch: false,
    searchValue: "",
    toggleFilter: false,
    // True once the assignments request has answered, so an empty list reads "No results"
    // instead of "Loading..." for ever.
    loaded: false
  };

  async componentDidMount() {
    const { getAllAssignments, getAllCourses } = this.props;

    // A failed list GET still ends the loading state (the error banner is the interceptor's).
    // R23: the two requests are independent; a failed course GET doesn't hide the assignments.
    await Promise.all([
      Promise.resolve(getAllCourses()).catch(() => {}),
      Promise.resolve(getAllAssignments()).catch(() => {})
    ]);
    if (!this.unmounted) this.setState({ loaded: true });
  }

  componentWillUnmount() {
    this.unmounted = true;
    this.props.clearFilteredList();
  }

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

  handleSort = item => {
    const { sortedCol, sortDirection, pageOfItems } = this.state;
    const result = sortDataTable(item, sortedCol, sortDirection, pageOfItems);

    this.setState({
      pageOfItems: result.sortedList,
      sortedCol: result.sortedCol,
      sortDirection: result.sortDirection
    });
  };

  handleEditRow = (row, index) => this.props.getAssignment(row.item.id);

  handlePreviewRow = (row) => {
    const { item } = row;
    const studentURL = process.env.REACT_APP_STUDENT_URL || "http://localhost:3001";
    window.open(
      `${studentURL}/assignment?c=${item.course.id}&s=${item.section.id}&a=${item.id}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  handleDeleteRow = (row, index) => {
    return this.setState({
      toggleMessageModal: true,
      message: `Delete ${row.name}`,
      messageModalType: "delete",
      id: row.item.id,
      name: row.name
    });
  };

  handleCloseMessageModal = value => {
    const itemID = this.state.id;
    return this.setState(
      {
        toggleMessageModal: false,
        modalLabel: "",
        message: "",
        messageModalType: "",
        name: "",
        id: ""
      },
      () => {
        if (value === "delete") {
          // A refused delete has no refetch to follow: R12 focus must not move later (N1-F1).
          Promise.resolve(this.props.deleteAssignment(itemID)).catch(
            cancelPendingDelete
          );
        } else {
          // Cancel, Escape or an overlay click (an event): R12 focus must not follow later.
          cancelPendingDelete();
        }
      }
    );
  };

  render() {
    if (this.props.redirect) {
      return <Redirect to={`/admin/assignments/edit`} />;
    }

    if (!this.props.assignments) {
      return (
        <PageTemplate
          title="Assignment Management"
          pageDesc="Assignment management allows you to create, modify, and delete assignments."
          primaryBTN={{
            path: `${this.props.match.path}/add`,
            text: "Add Assignment"
          }}
        >
          <div className="bold--lg">No results found</div>
        </PageTemplate>
      );
    }

    return (
      <PageTemplate
        title="Assignment Management"
        pageDesc="Assignment management allows you to create, modify, and delete assignments."
        primaryBTN={{
          path: `${this.props.match.path}/add`,
          text: "Add Assignment"
        }}
      >
        <SearchFilter
          assignmentKey="type"
          endDateKey="due"
          gradeKey="grade"
          list={this.props.assignments}
          keyName="name"
          publishedKey="published"
          selectedFilters={[
            "AssignmentFilter",
            "ClassFilter",
            "DateFilter",
            "PublishedFilter",
            "GradeFilter"
          ]}
          selectedClassFilters={["course", "module", "section"]}
          startDateKey="start"
          vocabFilter={false}
          courses={this.props.courses}
          placeholder="Search assignments lists for..."
          searchValue={this.state.searchValue}
          toggleFilter={this.state.toggleFilter}
          updateMatchedObj={this.updateMatchedObj}
          updateSearchValue={this.updateSearchValue}
          updateToggleFilter={this.updateToggleFilter}
        />

        <div className="mt-25 mb-50">
          {!this.props.filteredList.length ? (
            this.state.loaded ? (
              <div className="bold--md">No results</div>
            ) : (
              <div className="loader">Loading...</div>
            )
          ) : (
            <DataTable
              controlDeleteRow={this.handleDeleteRow}
              controlPreviewRow={this.handlePreviewRow}
              controlRowSort={this.handleSort}
              controlEditRow={this.handleEditRow}
              headers={["name", "type", "grade", "start", "due", "published"]}
              rows={this.state.pageOfItems.map((item, index) => ({
                name: item.name,
                type: item.type,
                grade: item.grade,
                start: item.start
                  ? moment.unix(item.start / 1000).format("MM/DD/YYYY")
                  : "N/A",
                due: item.due
                  ? moment.unix(item.due / 1000).format("MM/DD/YYYY")
                  : "N/A",
                published: Number(item.published) === 1 ? "Yes" : "No",
                id: `assignmentItem${item.id}`,
                item
              }))}
              sortDirection={this.state.sortDirection}
              sortedCol={this.state.sortedCol}
              addOns={["preview", "edit", "delete"]}
              editLabel="Edit"
              previewLabel="Preview"
            />
          )}
        </div>

        <Pagination
          list={this.props.filteredList}
          handleResult={pageOfItems => this.setState({ pageOfItems })}
        />

        <ModalDialog
          ariaLabel={`
                    Delete ${this.state.name}
                  `}
          controlCloseMessageModal={value =>
            this.handleCloseMessageModal(value)
          }
          message={this.state.message}
          messageModalIsOpen={this.state.toggleMessageModal}
          type={this.state.messageModalType}
        />
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  assignments: state.get.allAssignments,
  courses: state.get.allCourses,
  filteredList: state.searchFilter.filteredList,
  redirect: state.assignmentsForm.redirect
});

const mapDispatchToProps = dispatch => ({
  deleteAssignment: value => dispatch(deleteAssignment(value)),
  getAllAssignments: async () => dispatch(getAllAssignments()),
  getAssignment: value => dispatch(getAssignment(value)),
  getAllCourses: async () => dispatch(getAllCourses()),
  clearFilteredList: () => dispatch(clearFilteredList())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(Assignments)
);
