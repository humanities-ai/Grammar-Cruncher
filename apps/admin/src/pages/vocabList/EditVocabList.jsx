import React, { Component } from "react";
import { connect } from "react-redux";
import { Redirect, withRouter } from "react-router-dom";
import { updateVocabList } from "../../actions/HTTP-requests/putActions";
import {
  updateVocabFormSubmissionStatus,
  updateVocabListRedirect,
  resetAddRemoveVocabList
} from "../../actions/forms/vocabListActions";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PageTemplate from "../../components/PageTemplate";
import VocabList from "../../forms/vocabList/VocabList";

class EditVocabList extends Component {
  componentDidMount() {
    this.props.updateVocabListRedirect(false);
    this.props.updateVocabFormSubmissionStatus(false);
  }

  componentWillUnmount() {
    const {
      resetAddRemoveVocabList,
      updateVocabFormSubmissionStatus
    } = this.props;
    resetAddRemoveVocabList();
    updateVocabFormSubmissionStatus(false);
  }

  handleSubmit = () => {
    const { updateVocabList, vocabList } = this.props;
    updateVocabList(vocabList);
  };

  render() {
    const { submitted } = this.props;

    if (submitted) {
      return <Redirect to="/admin/vocablist" />;
    }

    return (
      <PageTemplate preventAlertClose={true} title="Edit Vocab List">
        <VocabList />
        <div className="form-container__btn-group mt-100">
          <button
            type="submit"
            className="primary-btn bold--md"
            onClick={this.handleSubmit}
          >
            <FontAwesomeIcon className="mr-15" icon="check-circle" />
            Submit
          </button>
        </div>
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  vocabList: state.vocabListForm.vocabList,
  submitted: state.vocabListForm.submitted
});

const mapDispatchToProps = dispatch => ({
  updateVocabList: value => dispatch(updateVocabList(value)),
  updateVocabListRedirect: value => dispatch(updateVocabListRedirect(value)),
  resetAddRemoveVocabList: () => dispatch(resetAddRemoveVocabList()),
  updateVocabFormSubmissionStatus: value =>
    dispatch(updateVocabFormSubmissionStatus(value))
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(EditVocabList)
);
