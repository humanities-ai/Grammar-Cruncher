import React, { Component } from "react";
import { connect } from "react-redux";
import { closeAlert } from "../../actions/components/alertActions";
import { pageBtn, updateTitle } from "../../actions/components/headerActions";
import Alert from "../Alert";
import PropTypes from "prop-types";

class PageTemplate extends Component {
  componentDidMount() {
    const {
      pageBtn,
      primaryBTN,
      title,
      updateTitle
    } = this.props;
    document.title = `${title} - Grammar Cruncher`;
    updateTitle(title);
    this.focusTitle(title, 10);
    if (primaryBTN) {
      pageBtn({ path: primaryBTN.path, text: primaryBTN.text });
    }
  }

  // Focus the page h1 once it shows this page's title: a screen reader speaks
  // the h1 when it takes focus, so focusing it before the store update has
  // rendered would announce the previous page's title.
  focusTitle = (title, tries) => {
    this.focusTimer = setTimeout(() => {
      const h1 = document.getElementById("page-title");
      if (h1 && h1.textContent === title) {
        h1.focus();
      } else if (tries > 0) {
        this.focusTitle(title, tries - 1);
      }
    }, 0);
  };

  componentWillUnmount() {
    clearTimeout(this.focusTimer);
    const { closeAlert, pageBtn, preventAlertClose, updateTitle } = this.props;
    updateTitle("");
    pageBtn({
      path: undefined,
      text: undefined
    });

    if (!preventAlertClose) {
      closeAlert();
    }
  }

  render() {
    const { children, pageDesc } = this.props;
    return (
      <React.Fragment>
        <Alert />
        {pageDesc && (
          <div className="grid">
            <div className="reg--sm mb-25 col-8--desktop col-12--tablet">
              {pageDesc}
            </div>
          </div>
        )}
        {children}
      </React.Fragment>
    );
  }
}

const mapDispatchToProps = dispatch => ({
  closeAlert: () => dispatch(closeAlert()),
  pageBtn: value => dispatch(pageBtn(value)),
  updateTitle: value => dispatch(updateTitle(value))
});

PageTemplate.defaultProps = {
  preventAlertClose: false
};

PageTemplate.propTypes = {
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.node),
    PropTypes.node
  ]).isRequired,
  pageDesc: PropTypes.string,
  preventAlertClose: PropTypes.bool,
  primaryBTN: PropTypes.object,
  title: PropTypes.string.isRequired
};

export default connect(
  null,
  mapDispatchToProps
)(PageTemplate);
