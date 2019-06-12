import React, { Component } from "react";
import { connect } from "react-redux";
import { sortDataTable } from "../../utils/dataTableUtils";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PropTypes from "prop-types";
import TabList from "../../components/TabList";
import DataTable from "../../components/DataTable";

class VocabPreview extends Component {
  state = {
    nounSortDirection: "none",
    nounSortedCol: "",
    verbSortDirection: "none",
    verbSortedCol: "",
    modifierSortDirection: "none",
    modifierSortedCol: ""
  };

  handleBackBTN = e => {
    e.preventDefault();
    return this.props.controlVocabView();
  };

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

  render() {
    const { vocabList } = this.props;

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
      <div>
        <button
          className="bold--md link-btn--light mb-25"
          onClick={this.handleBackBTN}
        >
          <FontAwesomeIcon icon="arrow-left" /> Back
        </button>

        <h2 className="bold--lg">{`Vocab List: ${vocabList &&
          vocabList.name}`}</h2>

        <TabList tabHeaders={["Noun", "Verb", "Modifier"]}>
          <div>
            {nounRows.length ? (
              <DataTable
                controlRowSort={item => this.handleSort(item, "noun")}
                headers={["spelling"]}
                rows={nounRows}
                sortDirection={nounSortDirection}
                sortedCol={nounSortedCol}
                title="List of nouns"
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
                controlRowSort={item => this.handleSort(item, "verb")}
                headers={["spelling"]}
                rows={verbRows}
                sortDirection={verbSortDirection}
                sortedCol={verbSortedCol}
                title="List of verbs"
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
                controlRowSort={item => this.handleSort(item, "modifier")}
                headers={["spelling", "pos"]}
                rows={modifierRows}
                sortDirection={modifierSortDirection}
                sortedCol={modifierSortedCol}
                title="List of modifiers"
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

VocabPreview.propTypes = {
  controlVocabView: PropTypes.func.isRequired,
  vocabList: PropTypes.object.isRequired
};

const mapStateToProps = state => ({
  words: state.get.allWords
});

export default connect(mapStateToProps)(VocabPreview);
