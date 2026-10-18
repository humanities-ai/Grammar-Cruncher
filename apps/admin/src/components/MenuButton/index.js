import React from "react";
import { connect } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { toggleMenu } from "../../actions/components/menuBTNActions";

const MenuButton = props => (
  <button
    className="secondary-btn bold--md right"
    onClick={() => props.toggleMenu(!props.menuState)}
  >
    {props.menuState ? (
      <FontAwesomeIcon className="mr-15" icon="times" />
    ) : (
      <FontAwesomeIcon className="mr-15" icon="bars" />
    )}
    Menu
  </button>
);

const mapStateToProps = state => ({
  menuState: state.menuBTN.toggleMenu
});

const mapDispatchToProps = dispatch => ({
  toggleMenu: value => dispatch(toggleMenu(value))
});

export default connect(
  mapStateToProps,
  mapDispatchToProps
)(MenuButton);
