import React, { Component } from "react";
import { NavLink } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

class NotFound extends Component {
  heading = React.createRef();

  componentDidMount() {
    document.title = "404: Page Not Found - Grammar Cruncher";
    if (this.heading.current) this.heading.current.focus();
  }

  render() {
    const { props } = this;
    return (
      <div className='error-page'>
        <div className='container center-children full-screen-height'>
          <section className='m-auto'>
            <h1 ref={this.heading} tabIndex='-1'>Hmm, that page doesn’t seem to exist.</h1>
            <div className='bold--md'>
              Not to worry though! You can either go back to your previously
              visited page or the home page.
            </div>
            <button
              type='button'
              className='secondary-btn bold--md mt-50 mr-25'
              onClick={() => props.history.goBack()}>
              <FontAwesomeIcon className='mr-15' icon='arrow-left' />
              Previous Page
            </button>
            <NavLink className='primary-btn bold--md' exact to='/'>
              <FontAwesomeIcon className='mr-15' icon='home' />
              Home
            </NavLink>
          </section>
        </div>
      </div>
    );
  }
}

export default NotFound;
