import React from "react";
import Footer from "../components/Footer";
import Header from "../components/Header";
import MainContainer from "../components/MainContainer";
import Navbar from "../components/Navbar";
import PropTypes from "prop-types";
import { CLASS_NAME, HIDDEN, STATUS_ID } from "../utils/announcer";

const MainLayout = props => (
  <div id="main-root" className="layout" tabIndex="-1">
    <Navbar />
    <div
      id={STATUS_ID}
      className={CLASS_NAME}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      style={HIDDEN}
    />
    <div
      className={CLASS_NAME}
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      style={HIDDEN}
    />
    <Header />
    <MainContainer>{props.children}</MainContainer>
    <Footer />
  </div>
);

MainLayout.propTypes = {
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.node),
    PropTypes.node
  ]).isRequired
};

export default MainLayout;
