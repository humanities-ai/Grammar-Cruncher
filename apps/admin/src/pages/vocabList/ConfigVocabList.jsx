import React, { Component } from "react";
import { connect } from "react-redux";
import { Redirect, withRouter } from "react-router-dom";
import {
  updateVocabListName,
  addAssignedTo,
  redirectToConfigList,
  resetGeneralVocabInfo,
  updateVocabFormSubmissionStatus
} from "../../actions/forms/vocabListActions";
import { updateConfigVocab } from "../../actions/HTTP-requests/putActions";
import { getAllCourses } from "../../actions/HTTP-requests/getActions";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PageTemplate from "../../components/PageTemplate";
import ConfigList from "../../forms/vocabList/ConfigList";

class ConfigVocabList extends Component {
  componentDidMount() {
    const {
      configList,
      updateVocabListName,
      addAssignedTo,
      redirectToConfigList,
      getAllCourses
    } = this.props;

    updateVocabListName(configList.name);
    redirectToConfigList(false);
    getAllCourses().then(() => {
      const { courses } = this.props;

      if (configList.module && configList.module.length) {
        const result = configList.module.map(item => ({
          course: courses.filter(course => course.id === item.courseid)[0],
          module: item
        }));

        addAssignedTo(result);
      }
    });
  }

  componentWillUnmount() {
    const {
      updateVocabFormSubmissionStatus,
      resetGeneralVocabInfo
    } = this.props;

    resetGeneralVocabInfo();
    updateVocabFormSubmissionStatus(false);
  }

  handleSubmit = () => {
    const { configList, updateConfigVocab, vocabListInfo } = this.props;

    const result = {
      module: vocabListInfo.assignedTo.map(item => ({
        moduleid: item.module.id
      })),
      name: vocabListInfo.name
    };

    updateConfigVocab(result, configList.id, vocabListInfo.name);
  };

  render() {
    const { submitted } = this.props;

    if (submitted) {
      return <Redirect to="/admin/vocablist" />;
    }

    return (
      <PageTemplate preventAlertClose={true} title="Config Vocab List">
        <ConfigList />
        <div className="form-container__btn-group mt-100">
          <button className="primary-btn bold--md" onClick={this.handleSubmit}>
            <FontAwesomeIcon className="mr-15" icon="check-circle" />
            Submit
          </button>
        </div>
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  configList: state.vocabListForm.configList,
  vocabListInfo: state.vocabListForm,
  courses: state.get.allCourses,
  submitted: state.vocabListForm.submitted
});

const mapDispatchToProps = dispatch => ({
  updateConfigVocab: (value, id, name) =>
    dispatch(updateConfigVocab(value, id, name)),
  updateVocabListName: value => dispatch(updateVocabListName(value)),
  getAllCourses: () => dispatch(getAllCourses()),
  addAssignedTo: value => dispatch(addAssignedTo(value)),
  redirectToConfigList: value => dispatch(redirectToConfigList(value)),
  resetGeneralVocabInfo: () => dispatch(resetGeneralVocabInfo()),
  updateVocabFormSubmissionStatus: value =>
    dispatch(updateVocabFormSubmissionStatus(value))
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(ConfigVocabList)
);
