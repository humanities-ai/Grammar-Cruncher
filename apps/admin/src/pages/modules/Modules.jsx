import React, { Component } from "react";
import { connect } from "react-redux";
import { deleteModule } from "../../actions/HTTP-requests/deleteActions";
import { Link, withRouter } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { getAllCourses } from "../../actions/HTTP-requests/getActions";
import AutoComplete from "../../components/AutoComplete";
import ModalDialog from "../../components/ModalDialog";
import PageTemplate from "../../components/PageTemplate";

class Modules extends Component {
  state = {
    courseSearchTerm: "",
    courseSearchObj: "",
    moduleName: "",
    moduleObj: "",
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
      moduleName: "",
      moduleObj: ""
    });
  };

  updateModuleSearch = (value, obj) => {
    return this.setState({
      moduleName: value,
      moduleObj: obj || ""
    });
  };

  handleClearCourseSearch = () => {
    return this.setState({
      courseSearchTerm: "",
      courseSearchObj: "",
      moduleName: "",
      moduleObj: ""
    });
  };

  handleClearModuleSearch = () => {
    return this.setState({
      moduleName: "",
      moduleObj: ""
    });
  };


  handleDeleteMSG = () => {
    return this.setState({
      toggleMessageModal: true,
      messageModalType: "delete",
      message: `Delete ${this.state.moduleName} from course ${
        this.state.courseSearchTerm
      }?`
    });
  };

  handleCloseMessageModal = value => {
    if (value === "delete") {
      const name = this.state.moduleName;
      const id = this.state.moduleObj.id;
      return this.setState(
        {
          toggleMessageModal: false,
          moduleName: "",
          moduleObj: "",
          courseSearchTerm: "",
          courseSearchObj: ""
        },
        () => {
          this.props.deleteModule({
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
        title="Module Management"
        pageDesc="Module management allows you to create new modules, modify existing
        modules, and delete modules. To delete or modify an existing module,
        first search for the course it belongs to and click view modules.
        Then search for the module and click on the edit or delete button."
        primaryBTN={{
          path: `${this.props.match.path}/add`,
          text: "Add Module"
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
            {!this.state.courseSearchObj.module && (
              <div className="bold--sm">
                Course does not contain any modules.
              </div>
            )}
            {this.state.courseSearchObj.module && (
              <React.Fragment>
                <div className="courses__input">
                  <AutoComplete
                    controlClear={this.handleClearModuleSearch}
                    controlUpdate={this.updateModuleSearch}
                    errorMsg="No modules to display"
                    keyName="name"
                    label="Select Module:"
                    list={this.state.courseSearchObj.module}
                    placeholder="e.g. travel"
                    searchValue={this.state.moduleName}
                    type="dropdown"
                  />
                </div>
                <div className="courses__btn-group">
                  <Link
                    aria-disabled={this.state.moduleObj ? undefined : true}
                    className={`
                    ${
                        this.state.moduleObj
                          ? "secondary-btn"
                          : "disabled-btn disabled-link"
                      }
                      bold--md 
                      mr-25 
                      courses__btn
                    `}
                    to={{
                      pathname: `/admin/modules/edit/${
                        encodeURIComponent(this.state.moduleObj.id)
                      }`,
                      state: {
                        course: this.state.courseSearchObj,
                        module: this.state.moduleObj
                      }
                    }}
                    onClick={event => {
                      if (!this.state.moduleObj) event.preventDefault();
                    }}
                  >
                    <FontAwesomeIcon icon="edit" />
                    <span className="courses__btn-text">Edit</span>
                  </Link>
                  <button
                    aria-disabled={this.state.moduleObj ? undefined : true}
                    className={`
                  ${
                    this.state.moduleObj
                      ? "negative-btn--high-contrast"
                      : "disabled-btn"
                  }
                  courses__btn 
                  bold--md
                `}
                    onClick={this.state.moduleObj ? this.handleDeleteMSG : event => event.preventDefault()}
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
              Delete ${this.state.moduleName} from course ${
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
  deleteModule: value => dispatch(deleteModule(value)),
  getAllCourses: () => dispatch(getAllCourses())
});

export default withRouter(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )(Modules)
);
