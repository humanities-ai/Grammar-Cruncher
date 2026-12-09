import React, { Component } from "react";
import { connect } from "react-redux";
import { deleteSection } from "../../actions/HTTP-requests/deleteActions";
import { Link, withRouter } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { getAllCourses } from "../../actions/HTTP-requests/getActions";
import AutoComplete from "../../components/AutoComplete";
import ModalDialog from "../../components/ModalDialog";
import PageTemplate from "../../components/PageTemplate";

class Sections extends Component {
  state = {
    courseSearchTerm: "",
    courseSearchObj: "",
    sectionName: "",
    sectionObj: "",
    messageModalType: undefined,
    message: undefined,
    toggleMessageModal: false
  };

  componentDidMount() {
    this.props.getAllCourses();
  }

  updateCourseSearch = (value, obj) => {
    return this.setState({
      courseSearchTerm: value,
      courseSearchObj: obj || "",
      sectionName: "",
      sectionObj: ""
    });
  };

  updateSectionSearch = (value, obj) => {
    return this.setState({
      sectionName: value,
      sectionObj: obj || ""
    });
  };

  handleClearCourseSearch = () => {
    return this.setState({
      courseSearchTerm: "",
      courseSearchObj: "",
      sectionName: "",
      sectionObj: ""
    });
  };

  handleClearSectionSearch = () => {
    return this.setState({
      sectionName: "",
      sectionObj: ""
    });
  };

  handleDeleteMSG = () => {
    return this.setState({
      toggleMessageModal: true,
      messageModalType: "delete",
      message: `Delete ${this.state.sectionName} from course ${
        this.state.courseSearchTerm
      }?`
    });
  };

  handleCloseMessageModal = value => {
    if (value === "delete") {
      const name = this.state.sectionName;
      const id = this.state.sectionObj.id;
      return this.setState(
        {
          toggleMessageModal: false,
          sectionName: "",
          sectionObj: "",
          courseSearchTerm: "",
          courseSearchObj: ""
        },
        () => {
          this.props.deleteSection({
            id,
            name
          });
        }
      );
    } else {
      return this.setState({ toggleMessageModal: false });
    }
  };

  render() {
    return (
      <PageTemplate
        title="Section Management"
        pageDesc="Section management allows you to create new sections, modify
        existing sections, and delete sections. To delete or modify an
        existing section, first search for the course it belongs to and
        click view sections. Then search for the section and click on the
        edit or delete button."
        primaryBTN={{
          path: `${this.props.match.path}/add`,
          text: "Add Section"
        }}
      >
        <section className="inset mt-25">
          <AutoComplete
            controlClear={this.handleClearCourseSearch}
            controlUpdate={this.updateCourseSearch}
            errorMsg="No courses to display"
            keyName="name"
            label="Select Course:"
            list={this.props.courses}
            placeholder="e.g. GER5006"
            searchValue={this.state.courseSearchTerm}
            type="dropdown"
          />
        </section>
        {this.state.courseSearchObj && (
          <section className="courses__container inset mt-25">
            {!this.state.courseSearchObj.section && (
              <div className="bold--sm">
                Course does not contain any sections.
              </div>
            )}
            {this.state.courseSearchObj.section && (
              <React.Fragment>
                <div className="courses__input">
                  <AutoComplete
                    controlClear={this.handleClearSectionSearch}
                    controlUpdate={this.updateSectionSearch}
                    errorMsg="No sections to display"
                    keyName="name"
                    label="Select Section:"
                    list={this.state.courseSearchObj.section}
                    placeholder="e.g. t600"
                    searchValue={this.state.sectionName}
                    type="dropdown"
                  />
                </div>
                <div className="courses__btn-group">
                  <Link
                    aria-disabled={this.state.sectionObj ? undefined : true}
                    className={`
                    ${
                      this.state.sectionObj
                        ? "secondary-btn"
                        : "disabled-btn disabled-link"
                    }
                      bold--md 
                      mr-25 
                      courses__btn
                    `}
                    to={{
                      pathname: `/admin/sections/edit/${encodeURIComponent(
                        this.state.sectionObj.id
                      )}`,
                      state: {
                        course: this.state.courseSearchObj,
                        section: this.state.sectionObj
                      }
                    }}
                    onClick={event => {
                      if (!this.state.sectionObj) event.preventDefault();
                    }}
                  >
                    <FontAwesomeIcon icon="edit" />
                    <span className="courses__btn-text">Edit</span>
                  </Link>
                  <button
                    aria-disabled={this.state.sectionObj ? undefined : true}
                    className={`
                  ${
                    this.state.sectionObj
                      ? "negative-btn--high-contrast"
                      : "disabled-btn"
                  }
                  courses__btn 
                  bold--md
                `}
                    onClick={this.state.sectionObj ? this.handleDeleteMSG : event => event.preventDefault()}
                  >
                    <FontAwesomeIcon icon="trash-alt" />
                    <span className="courses__btn-text">Delete</span>
                  </button>
                </div>
              </React.Fragment>
            )}
          </section>
        )}
        <ModalDialog
          ariaLabel={`
              Delete ${this.state.sectionName} from course ${
            this.state.courseSearchTerm
          }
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
  deleteSection: value => dispatch(deleteSection(value)),
  getAllCourses: () => dispatch(getAllCourses())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(Sections)
);
