import React, { Component } from "react";
import { connect } from "react-redux";
import { getAllCourses } from "../../actions/HTTP-requests/getActions";
import {
  updateVocabListName,
  updateCourseSearch,
  resetCourseSearch,
  updateModuleSearch,
  resetModuleSearch,
  updateAssignedTo,
  removeSingleAssignedTo,
  removeCourseModuleSearch
} from "../../actions/forms/vocabListActions";
import { updateAlert } from "../../actions/components/alertActions";
import SingleInput from "../../components/SingleInput";
import AutoComplete from "../../components/AutoComplete";

class ConfigList extends Component {
  componentDidMount() {
    this.props.getAllCourses();
  }

  handleCourseModuleInfo = (value, obj, updateSearch) => {
    return updateSearch({
      searchTerm: value,
      searchObj: obj || ""
    });
  };

  handleAssignTo = () => {
    const {
      generalVocabListInfo,
      updateAssignedTo,
      updateAlert,
      removeCourseModuleSearch
    } = this.props;
    const course = generalVocabListInfo.searchCourseObj;
    const module = generalVocabListInfo.searchModuleObj;

    const noDuplicates = generalVocabListInfo.assignedTo.every(item => {
      if (item.course.id === course.id && item.module.id === module.id) {
        return false;
      }
      return true;
    });

    if (course.length === 0) {
      updateAlert({
        type: "warning",
        message: `Please select a course!`
      });
    } else if (module.length === 0) {
      updateAlert({
        type: "warning",
        message: `Please select a module!`
      });
    } else if (!noDuplicates) {
      updateAlert({
        type: "warning",
        message: `already been added course: ${course.name}, module: ${
          module.name
        }!`
      });
    } else {
      updateAssignedTo({
        course: generalVocabListInfo.searchCourseObj,
        module: generalVocabListInfo.searchModuleObj
      }).then(() => removeCourseModuleSearch());
    }
  };

  render() {
    const {
      updateVocabListName,
      updateCourseSearch,
      generalVocabListInfo,
      updateModuleSearch,
      resetCourseSearch,
      resetModuleSearch,
      removeSingleAssignedTo
    } = this.props;

    return (
      <div>
        <div className="inset">
          <SingleInput
            content={generalVocabListInfo.name}
            controlChange={event => updateVocabListName(event.target.value)}
            inputType="text"
            label="Name:"
            maxLength="50"
            name="add-vocab-list"
            required={true}
          />
        </div>

        <div className="inset mt-50">
          <div className="bold--lg">Assigned to:</div>
          {generalVocabListInfo.assignedTo.length === 0 && (
            <div className="bold--sm mt-25">
              Not attached to any modules yet.
            </div>
          )}
          {generalVocabListInfo.assignedTo.map((item, index) => {
            return (
              <div
                className="card shadow--small flex space-between wrap center-align"
                key={`assigned${index}`}
              >
                <div>
                  <div className="inline-block mr-25">
                    <span className="bold--md">Course: </span>
                    {item.course.name}
                  </div>
                  <div className="inline-block mr-25">
                    <span className="bold--md">Module: </span>
                    {item.module.name}
                  </div>
                </div>
                <button
                  type="button"
                  className="negative-btn--high-contrast bold--md full-width-mobile mt-25--mobile"
                  onClick={() => removeSingleAssignedTo(index)}
                >
                  Delete
                </button>
              </div>
            );
          })}
          <div className="card block shadow--small mt-50">
            <div className="bold--lg mb-25">Assign Vocab List to:</div>
            <div className="courses__input mt-15">
              <AutoComplete
                controlClear={resetCourseSearch}
                controlUpdate={(value, obj) =>
                  this.handleCourseModuleInfo(value, obj, updateCourseSearch)
                }
                errorMsg="No courses to display"
                keyName="name"
                label="Select Course:"
                list={this.props.courses}
                placeholder="e.g. GER5006"
                searchValue={generalVocabListInfo.searchCourseTerm}
                type="dropdown"
              />
            </div>
            {generalVocabListInfo.searchCourseObj && (
              <div className="courses__input mt-25">
                <AutoComplete
                  controlClear={resetModuleSearch}
                  controlUpdate={(value, obj) =>
                    this.handleCourseModuleInfo(value, obj, updateModuleSearch)
                  }
                  errorMsg="No modules to display"
                  keyName="name"
                  label="Select Module:"
                  list={
                    generalVocabListInfo.searchCourseObj.module
                      ? generalVocabListInfo.searchCourseObj.module
                      : []
                  }
                  placeholder="e.g. travel"
                  searchValue={generalVocabListInfo.searchModuleTerm}
                  type="dropdown"
                />
              </div>
            )}
            <button
              type="button"
              className="primary-btn bold--md mt-50 full-width-mobile"
              onClick={this.handleAssignTo}
            >
              Assign
            </button>
          </div>
        </div>
      </div>
    );
  }
}

const mapStateToProps = state => ({
  generalVocabListInfo: state.vocabListForm,
  courses: state.get.allCourses
});

const mapDispatchToProps = dispatch => ({
  updateVocabListName: value => dispatch(updateVocabListName(value)),
  updateCourseSearch: value => dispatch(updateCourseSearch(value)),
  resetCourseSearch: () => dispatch(resetCourseSearch()),
  updateModuleSearch: value => dispatch(updateModuleSearch(value)),
  resetModuleSearch: () => dispatch(resetModuleSearch()),
  updateAssignedTo: async value => dispatch(updateAssignedTo(value)),
  updateAlert: value => dispatch(updateAlert(value)),
  removeSingleAssignedTo: value => dispatch(removeSingleAssignedTo(value)),
  removeCourseModuleSearch: async value =>
    dispatch(removeCourseModuleSearch(value)),
  getAllCourses: () => dispatch(getAllCourses())
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(ConfigList);
