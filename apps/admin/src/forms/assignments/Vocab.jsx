import React, { Component } from "react";
import { connect } from "react-redux";
import {
  updateAssignmentRecycle,
  updateAssignmentRecycleCount,
  updateAssignmentRecycleOrder,
  updateAssignmentSelectedRow
} from "../../actions/forms/assignmentsActions";
import CheckboxInput from "../../components/CheckboxInput";
import DataTable from "../../components/DataTable";
import RadioInput from "../../components/RadioInput";
import SingleInput from "../../components/SingleInput";
import { sortDataTable } from "../../utils/dataTableUtils";
import { classFilter } from "../../utils/searchFilterUtils";
import VocabPreview from "../../components/VocabPreview";
import { recycleAvailable } from "../../utils/recycleUtils";

// Vocab Recycle (docs/specs/vocab-recycle, R1-R2). CheckboxInput and RadioInput
// render each option's value as its label, so the labels are mapped to and
// from the reducer's values here.
const RECYCLE_LABEL = "Recycle Vocab";
const RECYCLE_ORDER_LABELS = {
  list: "From the vocab list",
  shuffle: "Shuffled"
};
const RECYCLE_BASKETS = [
  ["noun", "Wer? (nouns)"],
  ["verb", "Was? (verbs)"],
  ["modifier", "Modifiers"]
];

class Vocab extends Component {
  state = {
    preview: false,
    previewList: {},
    sortedCol: null,
    sortedDirection: "none",
    rows: []
  };

  componentDidMount() {
    const vocab = classFilter(
      this.props.courseObj,
      this.props.moduleObj,
      null,
      this.props.vocabLists,
      true
    );

    document.getElementById("vocab").focus();

    this.setState({ rows: vocab });
  }

  handleControlPreview = () => this.setState({ preview: false });

  handlePreview = item =>
    this.setState({
      preview: true,
      previewList: item
    });

  handleRecycle = () => this.props.updateAssignmentRecycle("on");

  handleRecycleCount = basket => e =>
    this.props.updateAssignmentRecycleCount(basket, e.target.value);

  handleRecycleOrder = label => {
    const order = Object.keys(RECYCLE_ORDER_LABELS).filter(
      key => RECYCLE_ORDER_LABELS[key] === label
    )[0];

    return order && this.props.updateAssignmentRecycleOrder(order);
  };

  handleRowSelection = id => this.props.updateAssignmentSelectedRow(id);

  handleSort = item => {
    const { sortedCol, sortDirection, rows } = this.state;
    const sortObj = sortDataTable(item, sortedCol, sortDirection, rows);

    return this.setState({
      rows: sortObj.sortedList,
      sortedCol: sortObj.sortedCol,
      sortDirection: sortObj.sortDirection
    });
  };

  renderRecycle() {
    const {
      recycle,
      recycleCounts,
      recycleOrders,
      recycleOrderSelection
    } = this.props;

    return (
      <div className="mt-50">
        <CheckboxInput
          controlChange={this.handleRecycle}
          legend="Student baskets"
          name="recycle"
          options={[RECYCLE_LABEL]}
          selectedOptions={recycle.length ? [RECYCLE_LABEL] : []}
        />
        {recycle.length > 0 && (
          <div className="inset mt-25">
            <p className="reg--md mb-25">
              Leave blank to show the whole basket
            </p>
            {RECYCLE_BASKETS.map(basket => (
              <SingleInput
                content={recycleCounts[basket[0]]}
                controlChange={this.handleRecycleCount(basket[0])}
                inputType="text"
                key={basket[0]}
                label={basket[1]}
                name={`recycle-${basket[0]}`}
              />
            ))}
            <RadioInput
              controlChange={this.handleRecycleOrder}
              legend="Order"
              name="recycleorder"
              options={recycleOrders.map(order => RECYCLE_ORDER_LABELS[order])}
              selectedOptions={recycleOrderSelection.map(
                order => RECYCLE_ORDER_LABELS[order]
              )}
            />
          </div>
        )}
      </div>
    );
  }

  render() {
    if (this.state.preview) {
      return (
        <VocabPreview
          controlVocabView={this.handleControlPreview}
          vocabList={this.state.previewList}
        />
      );
    }

    return (
      <React.Fragment>
        <h2 id="vocab" className="bold--lg mb-50" tabIndex="-1">
          Add Vocab List: Step 3 of 5
        </h2>
        <DataTable
          addOns={["select", "preview"]}
          controlPreviewRow={this.handlePreview}
          controlRowSelection={this.handleRowSelection}
          controlRowSort={this.handleSort}
          headers={["name"]}
          rows={this.state.rows}
          selectedRows={this.props.selectedRow}
          sortDirection={this.state.sortDirection}
          sortedCol={this.state.sortedCol}
        />
        {recycleAvailable() && this.renderRecycle()}
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  courseObj: state.assignmentsForm.courseObj,
  moduleObj: state.assignmentsForm.moduleObj,
  recycle: state.assignmentsForm.recycle,
  recycleCounts: state.assignmentsForm.recycleCounts,
  recycleOrders: state.assignmentsForm.recycleOrders,
  recycleOrderSelection: state.assignmentsForm.recycleOrderSelection,
  selectedRow: state.assignmentsForm.selectedRow,
  vocabLists: state.get.allVocab
});

const mapDispatchToProps = dispatch => ({
  updateAssignmentRecycle: value => dispatch(updateAssignmentRecycle(value)),
  updateAssignmentRecycleCount: (basket, value) =>
    dispatch(updateAssignmentRecycleCount(basket, value)),
  updateAssignmentRecycleOrder: value =>
    dispatch(updateAssignmentRecycleOrder(value)),
  updateAssignmentSelectedRow: value =>
    dispatch(updateAssignmentSelectedRow(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Vocab);
