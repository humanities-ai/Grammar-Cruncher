import React, { Component } from "react";
import { connect } from "react-redux";
import axios from "axios";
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
  removeModifierListItem,
  updateNounList,
  updateVerbList,
  updateModifierList,
} from "../../actions/forms/vocabListActions";
import {
  resetSearchFilter,
  updateFilteredList
} from "../../actions/components/searchFilterActions";
import { sortDataTable } from "../../utils/dataTableUtils";
import { apiParser } from "../../utils/httpUtils";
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
    modifierSortedCol: "",
    bulkOpen: false,
    bulkText: "",
    bulkResults: [],
    bulkLoading: false,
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

  handleBulkToggle = () => {
    this.setState(prev => ({
      bulkOpen: !prev.bulkOpen,
      bulkText: "",
      bulkResults: [],
    }));
  };

  handleBulkAdd = async () => {
    const { vocabList, updateNounList, updateVerbList, updateModifierList } = this.props;
    const words = this.state.bulkText
      .split("\n")
      .map(w => w.trim())
      .filter(w => w.length > 0);

    if (!words.length) return;

    this.setState({ bulkLoading: true, bulkResults: [] });

    // Track locally to handle Redux batching during sequential processing
    const nounIds = new Set(vocabList.nounlist.map(i => i.posid));
    const verbIds = new Set(vocabList.verblist.map(i => i.posid));
    const modKeys = new Set(vocabList.modifierlist.map(i => `${i.posid}|${i.pos}`));

    const results = [];

    for (const spelling of words) {
      try {
        const url = apiParser("word", {
          param2: `spelling?spelling=${encodeURIComponent(spelling)}`,
          devParam: "&",
        });
        const { data } = await axios.get(url);

        const added = [];
        const skipped = [];

        if (data.noun && data.noun.length) {
          const entry = data.noun[0];
          if (!nounIds.has(entry.id)) {
            updateNounList({ posid: entry.id, spelling: entry.spelling });
            nounIds.add(entry.id);
            added.push("noun");
          } else {
            skipped.push("noun");
          }
        }

        if (data.verb && data.verb.length) {
          const entry = data.verb[0];
          if (!verbIds.has(entry.id)) {
            updateVerbList({ posid: entry.id, spelling: entry.spelling });
            verbIds.add(entry.id);
            added.push("verb");
          } else {
            skipped.push("verb");
          }
        }

        for (const pos of ["modifier", "article", "preposition", "pronoun"]) {
          if (data[pos] && data[pos].length) {
            const entry = data[pos][0];
            const key = `${entry.id}|${pos}`;
            if (!modKeys.has(key)) {
              updateModifierList({ posid: entry.id, pos, spelling: entry.spelling });
              modKeys.add(key);
              added.push(pos);
            } else {
              skipped.push(pos);
            }
          }
        }

        // The API always returns all six buckets, empty ones included, and an
        // empty array is truthy -- so testing the keys reported every unknown
        // word as "already in list". Test for actual entries.
        const hasAny = ["noun", "verb", "modifier", "article", "preposition", "pronoun"]
          .some(pos => data[pos] && data[pos].length > 0);
        if (!hasAny) {
          results.push({ spelling, status: "not-found" });
        } else if (added.length > 0) {
          results.push({ spelling, status: "added", added });
        } else {
          results.push({ spelling, status: "skipped", skipped });
        }
      } catch (e) {
        results.push({ spelling, status: "error" });
      }
    }

    this.setState({ bulkLoading: false, bulkResults: results });
  };

  render() {
    const { toggleDictionary, toggleDictionaryModal, vocabList } = this.props;

    const {
      nounSortDirection,
      nounSortedCol,
      verbSortDirection,
      verbSortedCol,
      modifierSortDirection,
      modifierSortedCol,
      bulkOpen,
      bulkText,
      bulkResults,
      bulkLoading,
    } = this.state;

    // R19: rows are keyed by occurrence, so a word the list repeats still gets unique keys.
    const occurrence = () => {
      const seen = {};
      return base => {
        seen[base] = (seen[base] || 0) + 1;
        return `${base}-${seen[base]}`;
      };
    };
    const nounKey = occurrence();
    const verbKey = occurrence();
    const modifierKey = occurrence();

    const nounRows = vocabList
      ? vocabList.nounlist.map(item => ({
          spelling: item.spelling,
          id: `nounListItem${nounKey(item.posid)}`,
          item
        }))
      : [];

    const verbRows = vocabList
      ? vocabList.verblist.map(item => ({
          spelling: item.spelling,
          id: `verbListItem${verbKey(item.posid)}`,
          item
        }))
      : [];

    const modifierRows = vocabList
      ? vocabList.modifierlist.map(item => ({
          spelling: item.spelling,
          pos: item.pos,
          id: `modifierListItem${modifierKey(`${item.posid}-${item.pos}`)}`,
          item
        }))
      : [];

    return (
      <div>
        <div className="flex space-between wrap">
          <h2 id="vocablist" className="bold--lg" tabIndex="-1">{`Vocab List: ${vocabList &&
            vocabList.name}`}</h2>
          <div>
            <button
              type="button"
              className="primary-btn bold--md mb-25"
              onClick={toggleDictionaryModal}
            >
              <FontAwesomeIcon className="mr-15" icon="plus" />
              Add Word
            </button>
            <button
              type="button"
              className="secondary-btn bold--md mb-25 ml-15"
              onClick={this.handleBulkToggle}
            >
              Bulk Add
            </button>
          </div>
        </div>

        {bulkOpen && (
          <div className="bulk-vocab__panel">
            <p className="bold--md mb-15" id="bulk-vocab-label">
              Bulk Add — paste word spellings (one per line). Each word will be auto-sorted into the noun, verb, or modifier list based on its dictionary entry.
            </p>
            <textarea
              aria-labelledby="bulk-vocab-label"
              className="bulk-import__textarea"
              rows={6}
              value={bulkText}
              onChange={e => this.setState({ bulkText: e.target.value })}
              placeholder={"Professorin\nerklären\nheute"}
              lang="de"
              disabled={bulkLoading}
            />
            <button
              type="button"
              className="primary-btn bold--md mt-25"
              onClick={this.handleBulkAdd}
              disabled={!bulkText.trim() || bulkLoading}
            >
              {bulkLoading ? "Adding…" : "Add Words"}
            </button>
            {bulkResults.length > 0 && (
              <ul className="bulk-vocab__results">
                {bulkResults.map((r, i) => (
                  <li key={i} className={`bulk-vocab__result bulk-vocab__result--${r.status}`}>
                    <span lang="de" className="bold--sm">{r.spelling}</span>
                    {r.status === "added"   && ` — added to: ${r.added.join(", ")}`}
                    {r.status === "skipped" && ` — already in list: ${r.skipped.join(", ")}`}
                    {r.status === "not-found" && " — not found in dictionary"}
                    {r.status === "error"   && " — lookup failed"}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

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
                headers={[{ key: "spelling", lang: "de" }]}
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
                headers={[{ key: "spelling", lang: "de" }]}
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
                headers={[{ key: "spelling", lang: "de" }, "pos"]}
                rows={modifierRows}
                sortDirection={modifierSortDirection}
                sortedCol={modifierSortedCol}
                title="List of modifiers/&"
                addOns={["edit", "delete"]}
                editLabel="View"
                deleteLabel="Remove"
              />
            ) : (
              <div className="bold--sm mt-25 mb-25">
                No modifiers/& have been added!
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
  updateNounList: value => dispatch(updateNounList(value)),
  updateVerbList: value => dispatch(updateVerbList(value)),
  updateModifierList: value => dispatch(updateModifierList(value)),
  resetSearchFilter: () => dispatch(resetSearchFilter()),
  updateFilteredList: value => dispatch(updateFilteredList(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(VocabList);
