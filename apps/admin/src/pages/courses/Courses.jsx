import React, { Component } from "react";
import { connect } from "react-redux";
import { Link, withRouter } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { getAllCourses } from "../../actions/HTTP-requests/getActions";
import { deleteCourse } from "../../actions/HTTP-requests/deleteActions";
import AutoComplete from "../../components/AutoComplete";
import ModalDialog from "../../components/ModalDialog";
import PageTemplate from "../../components/PageTemplate";

class Courses extends Component {
  state = {
    searchTerm: "",
    searchObj: "",
    toggleMessageModal: false,
    messageModalType: undefined,
    message: undefined,
    course: undefined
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

  handleDeleteMSG = () => {
    const { section, module } = this.state.searchObj;
    const sectionEmpty = !Array.isArray(section) || !section.length;
    const moduleEmpty = !Array.isArray(module) || !module.length;

    if (sectionEmpty && moduleEmpty) {
      return this.setState({
        toggleMessageModal: true,
        messageModalType: "delete",
        message: `Delete ${this.state.searchTerm}`
      });
    } else {
      const statement =
        !sectionEmpty && !moduleEmpty
          ? `sections and modules.`
          : !sectionEmpty
          ? "sections"
          : "modules";

      return this.setState({
        toggleMessageModal: true,
        messageModalType: "alert",
        message: `Cannot delete ${
          this.state.searchTerm
        }. Course contains ${statement}.`
      });
    }
  };

  handleCloseMessageModal = value => {
    if (value === "delete") {
      return this.setState({ toggleMessageModal: false, searchTerm: "" }, () =>
        this.props.deleteCourse({
          id: this.state.searchObj.id,
          name: this.state.searchObj.name
        })
      );
    } else {
      return this.setState({ toggleMessageModal: false });
    }
  };

  render() {
    return (
      <PageTemplate
        title="Course Management"
        pageDesc="Course management allows you to create new courses, modify existing
        courses, and delete courses. To delete or modify an existing course,
        search for the course and click on the edit or delete button."
        primaryBTN={{
          path: `${this.props.match.path}/add`,
          text: "Add Course"
        }}
      >
        <div className="courses__container inset">
          <div className="courses__input">
            <AutoComplete
              controlClear={this.handleClearCourseSearch}
              controlUpdate={this.updateCourseSearch}
              errorMsg="No courses to display"
              keyName="name"
              label="Select Course:"
              list={this.props.courses}
              placeholder="e.g. GER5006"
              searchValue={this.state.searchTerm}
              type="dropdown"
            />
          </div>
          <div className="courses__btn-group">
            <Link
              aria-disabled={this.state.searchObj ? undefined : true}
              className={`
                ${
                  this.state.searchObj
                    ? "secondary-btn"
                    : "disabled-btn disabled-link"
                }
                bold--md 
                mr-25 
                courses__btn
              `}
              to={{
                pathname: `/admin/courses/edit/${encodeURIComponent(
                  this.state.searchObj.id
                )}`,
                state: {
                  course: this.state.searchObj
                }
              }}
              onClick={event => {
                if (!this.state.searchObj) event.preventDefault();
              }}
            >
              <FontAwesomeIcon icon="edit" />
              <span className="courses__btn-text">Edit</span>
            </Link>
            <button
              aria-disabled={this.state.searchObj ? undefined : true}
              className={`
                ${
                  this.state.searchObj
                    ? "negative-btn--high-contrast"
                    : "disabled-btn"
                }
                courses__btn 
                bold--md
              `}
              onClick={this.state.searchObj ? this.handleDeleteMSG : event => event.preventDefault()}
            >
              <FontAwesomeIcon icon="trash-alt" />
              <span className="courses__btn-text">Delete</span>
            </button>
          </div>
        </div>
        <ModalDialog
          ariaLabel={`
                      Delete ${this.state.searchTerm}
                    `}
          controlCloseMessageModal={value =>
            this.handleCloseMessageModal(value)
          }
          message={this.state.message}
          messageModalIsOpen={this.state.toggleMessageModal}
          type={this.state.messageModalType}
        />
      </PageTemplate>
    );
  }
}

const mapStateToProps = state => ({
  courses: state.get.allCourses
});

const mapDispatchToProps = dispatch => ({
  deleteCourse: value => dispatch(deleteCourse(value)),
  getAllCourses: () => dispatch(getAllCourses())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(Courses)
);
