import React, { Component } from "react";
import { connect } from "react-redux";
import { NavLink } from "react-router-dom";
import MenuButton from "../MenuButton";
import logo from "../../assets/images/GC-Logo.png";

let resize;

class Navbar extends Component {
  state = { isMobile: false };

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

  render() {
    const Desktop = (
      <nav className="navigation nav--desktop">
        <div className="logo">
          <a className="nav__skip-link" href="#gc-header">
            Skip to main content
          </a>
          <div className="nav__logo-container">
            <img
              className="nav__logo"
              src={logo}
              alt="German Grammar Cruncher"
            />
          </div>
        </div>
        <div className="bold--md nav__logo-name">Grammar Cruncher</div>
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
            <li className="nav__list-item">
              <NavLink
                activeClassName="bold--md nav-link--selected"
                className="bold--md nav-link"
                to="/assignments"
              >
                Assignments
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
        <div>
          <img
            className="nav__logo--mobile"
            src={logo}
            alt="German Grammar Cruncher"
          />
          <MenuButton />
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
              <li className="nav__list-item">
                <NavLink
                  activeClassName="bold--md nav-link--selected"
                  className="bold--md nav-link"
                  to="/assignments"
                >
                  Assignments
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

const mapStateToProps = state => ({
  menuState: state.menuBTN.toggleMenu
});

export default connect(mapStateToProps)(Navbar);
