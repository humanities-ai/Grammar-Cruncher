import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { NavLink } from "react-router-dom";
import PropTypes from "prop-types";

const NavItem = props => {
  const { icon, path, text } = props;

  return (
    <NavLink
      activeClassName="nav-link--selected col-3--tablet col-6--mobile"
      className="nav-link col-3--tablet col-6--mobile"
      exact={props.home}
      to={path}
    >
      <FontAwesomeIcon className="nav-link__icon" icon={icon} />
      {text}
    </NavLink>
  );
};

NavItem.propTypes = {
  icon: PropTypes.string.isRequired,
  path: PropTypes.string.isRequired,
  text: PropTypes.string.isRequired
};

export default NavItem;
