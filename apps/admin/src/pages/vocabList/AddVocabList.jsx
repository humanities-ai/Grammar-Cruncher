import React, { Component } from "react";
import { connect } from "react-redux";
import { Redirect, withRouter } from "react-router-dom";
import { addVocabList } from "../../actions/HTTP-requests/postActions";
import { updateVocabList } from "../../actions/HTTP-requests/putActions";
import {
  resetAddRemoveVocabList,
  updateVocabListRedirect,
  resetGeneralVocabInfo,
  updateVocabFormSubmissionStatus
} from "../../actions/forms/vocabListActions";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import uuid from "uuid";
import PageTemplate from "../../components/PageTemplate";
import ConfigList from "../../forms/vocabList/ConfigList";
import VocabList from "../../forms/vocabList/VocabList";
import Intermediary from "../../forms/vocabList/Intermediary";

class AddVocabList extends Component {
  state = { step: 0 };

  componentDidMount() {
    this.props.updateVocabListRedirect(false);
  }

  componentWillUnmount() {
    const {
      resetGeneralVocabInfo,
      updateVocabFormSubmissionStatus,
      resetAddRemoveVocabList
    } = this.props;

    resetAddRemoveVocabList();
    resetGeneralVocabInfo();
    updateVocabFormSubmissionStatus(false);
  }

  handleConfigSubmit = event => {
    event.preventDefault();
    const { addVocabList, name, assignedTo } = this.props;

    const result = { name };
    const module = assignedTo.map(item => ({
      moduleid: item.id
    }));

    if (module.length) result.module = module;

    return addVocabList(result).then(() => this.setState({ step: 1 }));
  };

  handleSubmit = event => {
    event.preventDefault();
    const {
      addVocabList,
      name,
      assignedTo,
      updateVocabList,
      vocabList
    } = this.props;
    const { step } = this.state;

    console.log(assignedTo);

    if (step === 0) {
      const result = { name };
      const module = assignedTo.map(item => ({
        id: item.module.id,
        name: item.module.name,
        courseid: item.course.id
      }));

      if (module.length) result.module = module;

      return addVocabList(result).then(() => this.setState({ step: 1 }));
    } else if (step === 2) {
      return updateVocabList(vocabList);
    }
  };

  render() {
    const { submittied } = this.props;
    const { step } = this.state;

    if (submittied) {
      return <Redirect to="/admin/vocablist" />;
    }

    return (
      <PageTemplate preventAlertClose={true} title="Add Vocab List">
        <form id={uuid()} onSubmit={this.handleSubmit}>
          {step === 0 && <ConfigList />}
          {step === 1 && (
            <Intermediary controlBtn={() => this.setState({ step: 2 })} />
          )}
          {step === 2 && <VocabList />}

          <div className="form-container__btn-group mt-100">
            {step === 0 && (
              <button type="submit" className="primary-btn bold--md">
                Next
                <FontAwesomeIcon className="ml-15" icon="arrow-right" />
              </button>
            )}

            {step === 2 && (
              <button type="submit" className="primary-btn bold--md">
                <FontAwesomeIcon className="mr-15" icon="check-circle" />
                Submit
              </button>
            )}
          </div>
        </form>
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  name: state.vocabListForm.name,
  assignedTo: state.vocabListForm.assignedTo,
  vocabList: state.vocabListForm.vocabList,
  submittied: state.vocabListForm.submitted
});

const mapDispatchToProps = dispatch => ({
  addVocabList: async value => dispatch(addVocabList(value)),
  updateVocabList: value => dispatch(updateVocabList(value)),
  updateVocabFormSubmissionStatus: value =>
    dispatch(updateVocabFormSubmissionStatus(value)),
  resetGeneralVocabInfo: () => dispatch(resetGeneralVocabInfo()),
  updateVocabListRedirect: value => dispatch(updateVocabListRedirect(value)),
  resetAddRemoveVocabList: () => dispatch(resetAddRemoveVocabList())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(AddVocabList)
);
