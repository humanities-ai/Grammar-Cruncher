import React, { Component } from "react";
import { connect } from "react-redux";
import {
  clearCourseSearch,
  clearModuleSearch,
  clearSectionSearch,
  courseAddAppliedFilter,
  courseRemoveAppliedFilter,
  moduleAddAppliedFilter,
  moduleRemoveAppliedFilter,
  removeCourseSearchObj,
  removeModuleSearchObj,
  removeSectionSearchObj,
  sectionAddAppliedFilter,
  sectionRemoveAppliedFilter,
  updateCourseSearchObj,
  updateCourseSearchValue,
  updateModuleSearchObj,
  updateModuleSearchValue,
  updateSectionSearchObj,
  updateSectionSearchValue
} from "../../actions/components/searchFilterActions";
import uuid from "uuid";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import AutoComplete from "../AutoComplete";
import PropTypes from "prop-types";

class ClassFilter extends Component {
  state = {
    key: uuid(),
    showCourse: false,
    showModule: false,
    showSection: false
  };

  componentDidMount() {
    this.props.selectedClassFilters.forEach(item => {
      switch (item) {
        case "course":
          return this.setState({ showCourse: true });
        case "module":
          return this.setState({ showModule: true });
        case "section":
          return this.setState({ showSection: true });
        default:
          return null;
      }
    });
  }

  updateClearCourseSearch = () => {
    const { clearCourseSearch, controlFilter } = this.props;

    console.log("clear search");

    return clearCourseSearch().then(() => controlFilter());
  };

  updateClearModuleSearch = () => {
    const { clearModuleSearch, controlFilter } = this.props;

    return clearModuleSearch().then(() => controlFilter());
  };

  updateClearSectionSearch = () => {
    const { clearSectionSearch, controlFilter } = this.props;

    return clearSectionSearch().then(() => controlFilter());
  };

  updateCourseSearch = (value, obj) => {
    const { controlFilter } = this.props;
    if (obj) {
      this.props.updateCourseSearchObj(obj);
      this.props.courseAddAppliedFilter(`Course: ${value}`);
    } else {
      this.props.removeCourseSearchObj();
      this.props.courseRemoveAppliedFilter();
    }
    return this.props
      .updateCourseSearchValue(value)
      .then(() => controlFilter());
  };

  updateModuleSearch = (value, obj) => {
    const { controlFilter } = this.props;
    if (obj) {
      this.props.updateModuleSearchObj(obj);
      this.props.moduleAddAppliedFilter(`Module: ${value}`);
    } else {
      this.props.removeModuleSearchObj();
      this.props.moduleRemoveAppliedFilter();
    }
    return this.props
      .updateModuleSearchValue(value)
      .then(() => controlFilter());
  };

  updateSectionSearch = (value, obj) => {
    const { controlFilter } = this.props;
    if (obj) {
      this.props.updateSectionSearchObj(obj);
      this.props.sectionAddAppliedFilter(`Section: ${value}`);
    } else {
      this.props.removeSectionSearchObj();
      this.props.sectionRemoveAppliedFilter();
    }
    return this.props
      .updateSectionSearchValue(value)
      .then(() => controlFilter());
  };

  render() {
    const {
      bodyID,
      controlFilterToggle,
      courses,
      courseSearchObj,
      courseSearchValue,
      headingID,
      moduleSearchValue,
      name,
      sectionSearchValue,
      toggleValue
    } = this.props;

    const { key, showCourse, showModule, showSection } = this.state;

    return (
      <div key={key}>
        <hr className="filter__hr" />
        <dt role="heading" aria-level="3" className="filter__category">
          <button
            aria-controls={bodyID}
            aria-expanded={toggleValue}
            className="filter__accordion-btn"
            id={headingID}
            onClick={() => controlFilterToggle("ClassFilter")}
          >
            {toggleValue && <FontAwesomeIcon className="mr-15" icon="times" />}
            {!toggleValue && <FontAwesomeIcon className="mr-15" icon="plus" />}
            <span className="bold--md">{name}</span>
          </button>
        </dt>
        {toggleValue && (
          <dd
            aria-labelledby={headingID}
            className="filter__btn-container"
            id={bodyID}
          >
            {showCourse && (
              <AutoComplete
                controlClear={this.updateClearCourseSearch}
                controlUpdate={this.updateCourseSearch}
                errorMsg="No courses to display"
                keyName="name"
                label="Select Course:"
                list={courses}
                placeholder="e.g. GER5006"
                searchValue={courseSearchValue}
                type="dropdown"
              />
            )}

            {showModule && courseSearchObj && (
              <div className="mt-25">
                <AutoComplete
                  controlClear={this.updateClearModuleSearch}
                  controlUpdate={this.updateModuleSearch}
                  errorMsg="No modules to display"
                  keyName="name"
                  label="Select Module:"
                  list={courseSearchObj.module || []}
                  placeholder="e.g. travel"
                  searchValue={moduleSearchValue}
                  type="dropdown"
                />
              </div>
            )}

            {showSection && courseSearchObj && (
              <div className="mt-25">
                <AutoComplete
                  controlClear={this.updateClearSectionSearch}
                  controlUpdate={this.updateSectionSearch}
                  errorMsg="No sections to display"
                  keyName="name"
                  label="Select Section:"
                  list={courseSearchObj.section || []}
                  placeholder="e.g. t600"
                  searchValue={sectionSearchValue}
                  type="dropdown"
                />
              </div>
            )}
          </dd>
        )}
      </div>
    );
  }
}

ClassFilter.propTypes = {
  controlFilter: PropTypes.func.isRequired,
  controlFilterToggle: PropTypes.func.isRequired,
  courses: PropTypes.array.isRequired,
  selectedClassFilters: PropTypes.array.isRequired,
  toggleValue: PropTypes.bool.isRequired
};

const mapStateToProps = state => ({
  bodyID: state.searchFilter.ClassFilter.bodyID,
  courseSearchObj: state.searchFilter.ClassFilter.courseSearchObj,
  courseSearchValue: state.searchFilter.ClassFilter.courseSearchValue,
  headingID: state.searchFilter.ClassFilter.headingID,
  moduleSearchObj: state.searchFilter.ClassFilter.moduleSearchObj,
  moduleSearchValue: state.searchFilter.ClassFilter.moduleSearchValue,
  name: state.searchFilter.ClassFilter.name,
  sectionSearchObj: state.searchFilter.ClassFilter.sectionSearchObj,
  sectionSearchValue: state.searchFilter.ClassFilter.sectionSearchValue
});

const mapDispatchToProps = dispatch => ({
  clearCourseSearch: async () => dispatch(clearCourseSearch()),
  clearModuleSearch: async () => dispatch(clearModuleSearch()),
  clearSectionSearch: async () => dispatch(clearSectionSearch()),
  courseAddAppliedFilter: value => dispatch(courseAddAppliedFilter(value)),
  courseRemoveAppliedFilter: () => dispatch(courseRemoveAppliedFilter()),
  moduleAddAppliedFilter: value => dispatch(moduleAddAppliedFilter(value)),
  moduleRemoveAppliedFilter: () => dispatch(moduleRemoveAppliedFilter()),
  removeCourseSearchObj: () => dispatch(removeCourseSearchObj()),
  removeModuleSearchObj: () => dispatch(removeModuleSearchObj()),
  removeSectionSearchObj: () => dispatch(removeSectionSearchObj()),
  sectionAddAppliedFilter: value => dispatch(sectionAddAppliedFilter(value)),
  sectionRemoveAppliedFilter: () => dispatch(sectionRemoveAppliedFilter()),
  updateCourseSearchObj: value => dispatch(updateCourseSearchObj(value)),
  updateCourseSearchValue: async value =>
    dispatch(updateCourseSearchValue(value)),
  updateModuleSearchObj: value => dispatch(updateModuleSearchObj(value)),
  updateModuleSearchValue: async value =>
    dispatch(updateModuleSearchValue(value)),
  updateSectionSearchObj: value => dispatch(updateSectionSearchObj(value)),
  updateSectionSearchValue: async value =>
    dispatch(updateSectionSearchValue(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(ClassFilter);
