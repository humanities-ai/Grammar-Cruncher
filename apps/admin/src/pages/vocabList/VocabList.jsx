import React, { Component } from "react";
import { connect } from "react-redux";
import { Redirect, withRouter } from "react-router-dom";
import {
  getVocabLists,
  getAllCourses
} from "../../actions/HTTP-requests/getActions";
import {
  updateList,
  updateVocabListRedirect,
  updateGeneralInfoList,
  redirectToConfigList
} from "../../actions/forms/vocabListActions";
import { deleteVocabList } from "../../actions/HTTP-requests/deleteActions";
import { clearFilteredList } from "../../actions/components/searchFilterActions";
import { sortDataTable } from "../../utils/dataTableUtils";
import DataTable, { cancelPendingDelete } from "../../components/DataTable";
import SearchFilter from "../../components/SearchFilter";
import Pagination from "../../components/Pagination";
import PageTemplate from "../../components/PageTemplate";
import ModalDialog from "../../components/ModalDialog";

class VocabList extends Component {
  state = {
    pageOfItems: [],
    sortedCol: "",
    sortDirection: "none",
    toggleMessageModal: false,
    modalLabel: "",
    message: "",
    messageModalType: "",
    id: "",
    name: "",

    matchedObj: {},
    searchMatch: false,
    searchValue: "",
    toggleFilter: false,
    // True once the vocab list request has answered, so an empty list reads "No results"
    // instead of "Loading..." for ever.
    loaded: false
  };

  componentDidMount() {
    // A failed list GET still ends the loading state (the error banner is the interceptor's).
    const done = () => {
      if (!this.unmounted) this.setState({ loaded: true });
    };
    this.props.getVocabLists().then(done, done);
    this.props.getAllCourses();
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

  handleEditRow = (row, index) => {
    const { updateList, updateVocabListRedirect } = this.props;
    updateList(row.item);
    updateVocabListRedirect(true);
  };

  handleConfigRow = (row, index) => {
    const { updateGeneralInfoList, redirectToConfigList } = this.props;
    updateGeneralInfoList(row.item);
    redirectToConfigList(true);
  };

  handleDeleteRow = (row, index) => {
    const { lists } = this.props;
    let inUse;
    lists.forEach(item => {
      if (item.id === row.item.id) {
        inUse = item.assigned;
      }
    });

    if (inUse) {
      return this.setState({
        toggleMessageModal: true,
        messageModalType: "alert",
        message: `Cannot delete vocab list. List in use by an assignment.`
      });
    }

    return this.setState({
      toggleMessageModal: true,
      message: `Delete ${row.name}`,
      messageModalType: "delete",
      id: row.item.id,
      name: row.name
    });
  };

  handleCloseMessageModal = value => {
    const id = this.state.id;
    const name = this.state.name;
    return this.setState(
      {
        toggleMessageModal: false,
        modalLabel: "",
        message: "",
        messageModalType: "",
        id: "",
        name: ""
      },
      () => {
        if (value === "delete") {
          // A refused delete has no refetch to follow: R12 focus must not move later (N1-F1).
          Promise.resolve(this.props.deleteVocabList({ id, name })).catch(
            cancelPendingDelete
          );
        } else {
          // Cancel, Escape, an overlay click (an event) or the "in use" alert: R12 focus
          // must not follow later.
          cancelPendingDelete();
        }
      }
    );
  };

  render() {
    const {
      lists,
      filteredList,
      redirectToEditVocab,
      redirectToConfig
    } = this.props;
    const { pageOfItems, sortDirection, sortedCol } = this.state;

    if (redirectToEditVocab) {
      return <Redirect to={`/admin/vocablist/edit`} />;
    }

    if (redirectToConfig) {
      return <Redirect to={`/admin/vocablist/config`} />;
    }

    if (!lists) {
      return (
        <PageTemplate
          title="Vocab List Management"
          pageDesc="Vocabulary List management allows you to create, modify, and delete
      vocab lists. If modifying a vocab list, config modifies categorical
      information while edit modifies the vocab list itself."
          primaryBTN={{
            path: `${this.props.match.path}/add`,
            text: "Add Vocab List"
          }}
        >
          <div className="bold--md mt-25">No results found</div>
        </PageTemplate>
      );
    }

    return (
      <PageTemplate
        title="Vocab List Management"
        pageDesc="Vocabulary List management allows you to create, modify, and delete
        vocab lists. If modifying a vocab list, config modifies categorical
        information while edit modifies the vocab list itself."
        primaryBTN={{
          path: `${this.props.match.path}/add`,
          text: "Add Vocab List"
        }}
      >
        <SearchFilter
          list={lists}
          keyName="name"
          selectedFilters={["ClassFilter"]}
          selectedClassFilters={["course", "module"]}
          vocabFilter={true}
          courses={this.props.courses}
          placeholder="Search vocab lists for..."
          searchValue={this.state.searchValue}
          toggleFilter={this.state.toggleFilter}
          updateMatchedObj={this.updateMatchedObj}
          updateSearchMatch={this.updateSearchMatch}
          updateSearchValue={this.updateSearchValue}
          updateToggleFilter={this.updateToggleFilter}
        />

        {filteredList.length ? (
          <div className="bold--md mt-25">{`${filteredList.length} results found`}</div>
        ) : this.state.loaded ? (
          <div className="bold--md mt-25">No results</div>
        ) : (
          <div className="loader">Loading...</div>
        )}

        <div className="mb-50">
          {filteredList.length > 0 && (
            <DataTable
              controlDeleteRow={this.handleDeleteRow}
              controlRowSort={this.handleSort}
              controlEditRow={this.handleEditRow}
              controlConfigRow={this.handleConfigRow}
              headers={["name"]}
              rows={pageOfItems.map((item, index) => ({
                name: item.name,
                id: `vocabListItem${item.id}`,
                item
              }))}
              sortDirection={sortDirection}
              sortedCol={sortedCol}
              addOns={["config", "edit", "delete"]}
              editLabel="Edit"
              configLabel="Config"
            />
          )}
        </div>

        <Pagination
          list={filteredList}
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
  lists: state.get.allVocab,
  courses: state.get.allCourses,
  vocabList: state.vocabListForm.vocabList,
  redirectToEditVocab: state.vocabListForm.vocabRedirect,
  redirectToConfig: state.vocabListForm.configRedirect,
  configList: state.vocabListForm.configList,
  filteredList: state.searchFilter.filteredList
});

const mapDispatchToProps = dispatch => ({
  getAllCourses: () => dispatch(getAllCourses()),
  deleteVocabList: value => dispatch(deleteVocabList(value)),
  getVocabLists: () => dispatch(getVocabLists()),
  updateList: value => dispatch(updateList(value)),
  updateVocabListRedirect: value => dispatch(updateVocabListRedirect(value)),
  updateGeneralInfoList: value => dispatch(updateGeneralInfoList(value)),
  redirectToConfigList: value => dispatch(redirectToConfigList(value)),
  clearFilteredList: () => dispatch(clearFilteredList())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(VocabList)
);
