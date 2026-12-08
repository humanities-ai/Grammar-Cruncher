import React, { Component } from "react";
import { connect } from "react-redux";
import globalRoutes from "../../routes/globalRoutes";
import logo from "../../assets/images/GC-Logo.png";
import NavItem from "../NavItem";
import MenuButton from "../MenuButton";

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

  handleSkip = e => {
    const main = document.getElementById("main");
    if (main) {
      e.preventDefault();
      main.focus();
    }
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
      <React.Fragment>
        <div className="logo">
          <div className="nav__logo-container">
            <img
              className="nav__logo"
              src={logo}
              alt="German Grammar Cruncher"
            />
          </div>
        </div>
        <nav className="navigation nav--desktop">
          <div className="bold--md nav__logo-name">Grammar Cruncher</div>
          <ul className="nav__list">
            {globalRoutes.map((item, index) => (
              <li key={`desktop-navitem-${index}`}>
                <NavItem
                  icon={item.icon}
                  path={item.path}
                  text={item.text}
                  home={index === 0}
                />
              </li>
            ))}
          </ul>
        </nav>
      </React.Fragment>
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
            <div className="grid">
              {globalRoutes.map((item, index) => (
                <NavItem
                  icon={item.icon}
                  path={item.path}
                  text={item.text}
                  home={index === 0}
                />
              ))}
            </div>
          </div>
        )}
      </nav>
    );

    return (
      <React.Fragment>
        <a
          className="nav__skip-link"
          href="#main"
          onClick={this.handleSkip}
        >
          Skip to main content
        </a>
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
