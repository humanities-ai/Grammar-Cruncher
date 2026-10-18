import React, { Component } from "react";
import { connect } from "react-redux";
import { updateAssignmentSelectedRow } from "../../actions/forms/assignmentsActions";
import DataTable from "../../components/DataTable";
import { sortDataTable } from "../../utils/dataTableUtils";
import { classFilter } from "../../utils/searchFilterUtils";
import VocabPreview from "../../components/VocabPreview";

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
        <h2 id="vocab" className="bold--lg mb-50">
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
      </React.Fragment>
    );
  }
}

const mapStateToProps = state => ({
  courseObj: state.assignmentsForm.courseObj,
  moduleObj: state.assignmentsForm.moduleObj,
  selectedRow: state.assignmentsForm.selectedRow,
  vocabLists: state.get.allVocab
});

const mapDispatchToProps = dispatch => ({
  updateAssignmentSelectedRow: value =>
    dispatch(updateAssignmentSelectedRow(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(Vocab);
