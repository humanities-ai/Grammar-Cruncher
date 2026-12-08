import React from "react";
import { connect } from "react-redux";
import { NavLink, withRouter } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

const Header = props => (
  <header id="gc-header" className="header">
    <div className="container">
      <div className="grid header-margin">
        <div className=" col-7--desktop  col-6--tablet col-12--mobile">
          <h1 id="page-title" className="title" tabIndex="-1">{props.pageTitle}</h1>
        </div>
        {props.primaryBtn.path && (
          <div className="center-children col-5--desktop col-6--tablet col-12--mobile">
            <div>
              <NavLink
                className="bold--md primary-btn header__btn"
                exact
                to={props.primaryBtn.path}
              >
                <FontAwesomeIcon className="mr-15" icon="plus" />
                {props.primaryBtn.text}
              </NavLink>
            </div>
          </div>
        )}
      </div>
    </div>
  </header>
);

const mapStateToProps = state => ({
  pageTitle: state.header.pageTitle,
  primaryBtn: state.header.primaryBtn
});

export default withRouter(connect(mapStateToProps)(Header));
