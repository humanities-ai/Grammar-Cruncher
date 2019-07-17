import React, { Component } from "react";
import { connect } from "react-redux";
import { Link, withRouter } from "react-router-dom";
import { getAllCourses } from "../actions/HTTP-requests/getActions";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PageTemplate from "../components/PageTemplate";
import AutoComplete from "../components/AutoComplete";

class SelectCourse extends Component {
  state = {
    searchTerm: "",
    searchObj: ""
  };

  componentDidMount() {
    this.props.getAllCourses();
  }

  updateCourseSearch = (value, obj) => {
    return this.setState({
      searchTerm: value,
      searchObj: obj || ""
    });
  };

  handleClearCourseSearch = () => {
    return this.setState({
      searchTerm: "",
      searchObj: ""
    });
  };

  render() {
    return (
      <PageTemplate title="Select Course">
        <div className="inset mb-50">
          <AutoComplete
            controlClear={this.handleClearCourseSearch}
            controlUpdate={this.updateCourseSearch}
            errorMsg="No courses to display"
            keyName="name"
            label="Course:"
            list={this.props.courses}
            placeholder="e.g. GER5006"
            searchValue={this.state.searchTerm}
            type="dropdown"
          />
        </div>
        <div className="flex flex-end">
          <Link
            className={`
                ${
                  this.state.searchObj
                    ? "primary-btn"
                    : "disabled-btn disabled-link"
                }
                bold--md 
              `}
            to={{
              pathname: `/assignments/${encodeURIComponent(
                this.state.searchObj.id
              )}`,
              state: {
                course: this.state.searchObj
              }
            }}
          >
            <span className="mr-10">Next</span>
            <FontAwesomeIcon icon="arrow-right" />
          </Link>
        </div>
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  courses: state.get.allCourses
});

const mapDispatchToProps = dispatch => ({
  getAllCourses: () => dispatch(getAllCourses())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(SelectCourse)
);
