import React, { Component } from "react";
import { connect } from "react-redux";
import {
  closeDictionaryModal,
  toggleDictionaryModal,
  updatedSelectedWord
} from "../../actions/components/dictionaryModalActions";
import {
  replaceNounList,
  removeNounListItem,
  replaceVerbList,
  removeVerbListItem,
  replaceModifierList,
  removeModifierListItem
} from "../../actions/forms/vocabListActions";
import {
  resetSearchFilter,
  updateFilteredList
} from "../../actions/components/searchFilterActions";
import { sortDataTable } from "../../utils/dataTableUtils";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import TabList from "../../components/TabList";
import DataTable from "../../components/DataTable";
import DictionaryModal from "../../components/DictionaryModal";

class VocabList extends Component {
  state = {
    nounSortDirection: "none",
    nounSortedCol: "",
    verbSortDirection: "none",
    verbSortedCol: "",
    modifierSortDirection: "none",
    modifierSortedCol: ""
  };

  componentDidMount() {
    document.getElementById("vocablist").focus();
  }

  handleSort = (item, type) => {
    const {
      nounSortedCol,
      nounSortDirection,
      verbSortedCol,
      verbSortDirection,
      modifierSortedCol,
      modifierSortDirection
    } = this.state;

    const {
      vocabList,
      replaceNounList,
      replaceVerbList,
      replaceModifierList
    } = this.props;

    switch (type) {
      case "noun":
        const nounResult = sortDataTable(
          item,
          nounSortedCol,
          nounSortDirection,
          vocabList.nounlist
        );
        return this.setState(
          {
            nounSortedCol: nounResult.sortedCol,
            nounSortDirection: nounResult.sortDirection
          },
          () => replaceNounList(nounResult.sortedList)
        );
      case "verb":
        const verbResult = sortDataTable(
          item,
          verbSortedCol,
          verbSortDirection,
          vocabList.verblist
        );
        return this.setState(
          {
            verbSortedCol: verbResult.sortedCol,
            verbSortDirection: verbResult.sortDirection
          },
          () => replaceVerbList(verbResult.sortedList)
        );
      case "modifier":
        const modifierResult = sortDataTable(
          item,
          modifierSortedCol,
          modifierSortDirection,
          vocabList.modifierlist
        );
        return this.setState(
          {
            modifierSortedCol: modifierResult.sortedCol,
            modifierSortDirection: modifierResult.sortDirection
          },
          () => replaceModifierList(modifierResult.sortedList)
        );
      default:
        return undefined;
    }
  };

  handleEditRow = row => {
    const { updatedSelectedWord, toggleDictionaryModal } = this.props;

    return updatedSelectedWord(row.spelling).then(() =>
      toggleDictionaryModal()
    );
  };

  handleDeleteWord = (row, index, type) => {
    const {
      removeNounListItem,
      removeVerbListItem,
      removeModifierListItem
    } = this.props;

    switch (type) {
      case "noun":
        return removeNounListItem(row.item.posid);
      case "verb":
        return removeVerbListItem(row.item.posid);
      case "modifier":
        return removeModifierListItem(row.item);
      default:
        return undefined;
    }
  };

  handleCloseModal = () => {
    this.props.resetSearchFilter();
    this.props.updateFilteredList(this.props.words);
    this.props.closeDictionaryModal();
  };

  render() {
    const { toggleDictionary, toggleDictionaryModal, vocabList } = this.props;

    const {
      nounSortDirection,
      nounSortedCol,
      verbSortDirection,
      verbSortedCol,
      modifierSortDirection,
      modifierSortedCol
    } = this.state;

    const nounRows = vocabList
      ? vocabList.nounlist.map((item, index) => ({
          spelling: item.spelling,
          id: `nounListItem${index}`,
          item
        }))
      : [];

    const verbRows = vocabList
      ? vocabList.verblist.map((item, index) => ({
          spelling: item.spelling,
          id: `verbListItem${index}`,
          item
        }))
      : [];

    const modifierRows = vocabList
      ? vocabList.modifierlist.map((item, index) => ({
          spelling: item.spelling,
          pos: item.pos,
          id: `modifierListItem${index}`,
          item
        }))
      : [];

    return (
      <div id="vocablist">
        <div className="flex space-between wrap">
          <h2 className="bold--lg">{`Vocab List: ${vocabList &&
            vocabList.name}`}</h2>
          <button
            type="button"
            className="primary-btn bold--md mb-25"
            onClick={toggleDictionaryModal}
          >
            <FontAwesomeIcon className="mr-15" icon="plus" />
            Add Word
          </button>
        </div>

        <DictionaryModal
          dictionaryModalIsOpen={toggleDictionary}
          controlCloseDictionaryModal={this.handleCloseModal}
        />

        <TabList tabHeaders={["Noun", "Verb", "Modifier"]}>
          <div>
            {nounRows.length ? (
              <DataTable
                controlDeleteRow={(row, index) =>
                  this.handleDeleteWord(row, index, "noun")
                }
                controlEditRow={this.handleEditRow}
                controlRowSort={item => this.handleSort(item, "noun")}
                headers={["spelling"]}
                rows={nounRows}
                sortDirection={nounSortDirection}
                sortedCol={nounSortedCol}
                title="List of nouns"
                addOns={["edit", "delete"]}
                editLabel="View"
                deleteLabel="Remove"
              />
            ) : (
              <div className="bold--sm mt-25 mb-25">
                No nouns have been added!
              </div>
            )}
          </div>
          <div>
            {verbRows.length ? (
              <DataTable
                controlDeleteRow={(row, index) =>
                  this.handleDeleteWord(row, index, "verb")
                }
                controlEditRow={this.handleEditRow}
                controlRowSort={item => this.handleSort(item, "verb")}
                headers={["spelling"]}
                rows={verbRows}
                sortDirection={verbSortDirection}
                sortedCol={verbSortedCol}
                title="List of verbs"
                addOns={["edit", "delete"]}
                editLabel="View"
                deleteLabel="Remove"
              />
            ) : (
              <div className="bold--sm mt-25 mb-25">
                No verbs have been added!
              </div>
            )}
          </div>
          <div>
            {modifierRows.length ? (
              <DataTable
                controlDeleteRow={(row, index) =>
                  this.handleDeleteWord(row, index, "modifier")
                }
                controlEditRow={this.handleEditRow}
                controlRowSort={item => this.handleSort(item, "modifier")}
                headers={["spelling", "pos"]}
                rows={modifierRows}
                sortDirection={modifierSortDirection}
                sortedCol={modifierSortedCol}
                title="List of modifiers"
                addOns={["edit", "delete"]}
                editLabel="View"
                deleteLabel="Remove"
              />
            ) : (
              <div className="bold--sm mt-25 mb-25">
                No modifiers have been added!
              </div>
            )}
          </div>
        </TabList>
      </div>
    );
  }
}

const mapStateToProps = state => ({
  words: state.get.allWords,
  vocabList: state.vocabListForm.vocabList,
  toggleDictionary: state.dictionaryModal.toggle
});

const mapDispatchToProps = dispatch => ({
  closeDictionaryModal: () => dispatch(closeDictionaryModal()),
  toggleDictionaryModal: async () => dispatch(toggleDictionaryModal()),
  updatedSelectedWord: async value => dispatch(updatedSelectedWord(value)),
  replaceNounList: value => dispatch(replaceNounList(value)),
  removeNounListItem: value => dispatch(removeNounListItem(value)),
  replaceVerbList: value => dispatch(replaceVerbList(value)),
  removeVerbListItem: value => dispatch(removeVerbListItem(value)),
  replaceModifierList: value => dispatch(replaceModifierList(value)),
  removeModifierListItem: value => dispatch(removeModifierListItem(value)),
  resetSearchFilter: () => dispatch(resetSearchFilter()),
  updateFilteredList: value => dispatch(updateFilteredList(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(VocabList);
