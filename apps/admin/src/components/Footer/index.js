import React from "react";
import UFLogo from "../../assets/images/UF-Logo.png";

const Footer = () => {
  return (
    <footer className="footer">
      <img
        className="footer__logo"
        src={UFLogo}
        alt="University of Florida Logo"
      />
    </footer>
  );
};

export default Footer;
