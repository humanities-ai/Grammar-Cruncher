import React, { Component } from "react";
import { connect } from "react-redux";
import { NavLink, withRouter } from "react-router-dom";
// import MenuButton from "../MenuButton";
import logo from "../../assets/images/GC-Logo.png";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faAngleLeft } from "@fortawesome/free-solid-svg-icons";
import { updateBackButton } from "../../actions/pages/assignmentActions";

let resize;

class Navbar extends Component {
  constructor(props) {
    super(props);
    this.state = { isMobile: false, directionClick: false };
    this.onDirectionClick = this.onDirectionClick.bind(this);
  }

  onDirectionClick() {
    this.setState({
      directionClick: true,
    });
  }

  componentDidMount() {
    this.handleSize();
    window.addEventListener("resize", this.handleResize);
  }

  componentWillUnmount() {
    window.removeEventListener("resize", this.handleResize);
  }

  handleResize = () => {
    clearTimeout(resize);
    resize = setTimeout(this.handleSize, 250);
  };

  handleSize = () => {
    switch (true) {
      case window.innerWidth <= 1024:
        return this.setState({ isMobile: true });
      default:
        return this.setState({ isMobile: false });
    }
  };

  // Hash navigation under react-router doesn't move focus, so do it here.
  skipToMain = (e) => {
    const main = document.getElementById("main");
    if (main) {
      e.preventDefault();
      main.focus();
    }
  };

  goBack = () => {
    window.history.back();
  };

  render() {
    let backTitle;

    switch (this.props.pageTitle) {
      case "Select Course and Section":
        backTitle = "";
        break;
      case "Assignments":
        backTitle = "Course and Section";
        break;
      case "Directions":
        backTitle = "Assignments";
        break;
      default:
    }

    const skipLink = (
      <a
        className="nav__skip-link"
        href="#main"
        onClick={this.skipToMain}
      >
        Skip to main content
      </a>
    );

    const Desktop = (
      <nav className="navigation nav--desktop">
        <div className="logo">
          {skipLink}
          <div className="nav__logo-container">
            <NavLink to="/">
              <img
                className="nav__logo"
                src={logo}
                alt="German Grammar Cruncher"
              />
            </NavLink>
          </div>
        </div>
        <div className="bold--md nav__logo-name">
          <NavLink to="/">Grammar Cruncher</NavLink>
        </div>
        <div className="nav__list-container">
          <ul className="nav__list">
            <li className="nav__list-item">
              <NavLink
                activeClassName="bold--md nav-link--selected"
                className="bold--md nav-link"
                exact={true}
                to="/"
              >
                Select Course
              </NavLink>
            </li>
          </ul>
        </div>
      </nav>
    );

    const Mobile = (
      <nav
        className={`
        nav--mobile
        ${
          this.props.menuState
            ? "nav__mobile-bg--open"
            : "nav__mobile-bg--closed"
        }
      `}
      >
        {skipLink}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <>
            {this.props.pageTitle === "Language Set" && (
              <button
                type="button"
                className="nav__back-btn"
                onClick={() => {
                  this.props.updateBackButton();
                }}
              >
                <FontAwesomeIcon
                  icon={faAngleLeft}
                  size="3x"
                  color="black"
                  aria-hidden="true"
                />
                <span className="nav__back-label">Directions</span>
              </button>
            )}
            {backTitle ? (
              <button
                type="button"
                className="nav__back-btn"
                onClick={this.goBack}
              >
                <FontAwesomeIcon
                  icon={faAngleLeft}
                  size="3x"
                  color="black"
                  aria-hidden="true"
                />
                <span className="nav__back-label">{backTitle}</span>
              </button>
            ) : (
              <div />
            )}
          </>
          <div
            style={{
              color: "black",
              fontSize: "24px",
            }}
          >
            {this.props.pageTitle !== "Language Set"
              ? backTitle
                ? ""
                : "Grammar Cruncher"
              : null}
          </div>
          <img
            className="nav__logo--mobile"
            src={logo}
            alt="German Grammar Cruncher"
          />
          {/* <MenuButton /> */}
        </div>
        {this.props.menuState && (
          <div className="nav__menu">
            <ul className="nav__list">
              <li className="nav__list-item">
                <NavLink
                  activeClassName="bold--md nav-link--selected"
                  className="bold--md nav-link"
                  exact={true}
                  to="/"
                >
                  Change Course
                </NavLink>
              </li>
            </ul>
          </div>
        )}
      </nav>
    );

    return (
      <React.Fragment>
        {!this.state.isMobile && Desktop}
        {this.state.isMobile && Mobile}
      </React.Fragment>
    );
  }
}

const mapStateToProps = (state) => ({
  menuState: state.menuBTN.toggleMenu,
  courseID: state.route.courseID,
  sectionID: state.route.sectionID,
  pageTitle: state.mainContainer.pageTitle,
  assignmentName: state.get.assignment.name,
});

const mapDispatchToProps = (dispatch) => ({
  updateBackButton: (value) => dispatch(updateBackButton(value)),
});

export default withRouter(connect(mapStateToProps, mapDispatchToProps)(Navbar));
