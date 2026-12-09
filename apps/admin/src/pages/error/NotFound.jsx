import React, { Component } from "react";
import { NavLink } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

const skipToMain = e => {
  const main = document.getElementById("main");
  if (main) {
    e.preventDefault();
    main.focus();
  }
};

class NotFound extends Component {
  h1 = React.createRef();

  componentDidMount() {
    document.title = "404: Page Not Found - Grammar Cruncher";
    if (this.h1.current) this.h1.current.focus();
  }

  render() {
    return (
    <div className="error-page">
      <a className="nav__skip-link" href="#main" onClick={skipToMain}>
        Skip to main content
      </a>
      <main
        id="main"
        className="container center-children full-screen-height"
        tabIndex="-1"
      >
        <section className="m-auto">
          <h1 ref={this.h1} tabIndex="-1">Hmm, that page doesn’t seem to exist.</h1>
          <div className="bold--md">
            Not to worry though! You can either go back to your previously
            visited page or the home page.
          </div>
          {/* <a
            className="secondary-btn bold--md mt-50 mr-25"
            href="javascript:history.back()"
          >
            <FontAwesomeIcon className="mr-15" icon="arrow-left" />
            Previous Page
          </a> */}
          <NavLink className="primary-btn bold--md" exact to="/admin">
            <FontAwesomeIcon className="mr-15" icon="home" />
            Home
          </NavLink>
        </section>
      </main>
    </div>
  );
  }
}

export default NotFound;
