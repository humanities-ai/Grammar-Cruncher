import React, { Component } from "react";
import { connect } from "react-redux";
import Tray from "../Tray";
import PhraseBuilder from "../PhraseBuilder";
import PropTypes from "prop-types";
import { ensureRegions } from "../../utils/announcer";

class MainContainer extends Component {
  // Set when a new page title arrives; cleared once the h1 has taken focus. The h1 is focused only
  // after it renders the new heading, so a screen reader speaks the page it is on.
  focusPending = false;

  componentDidMount() {
    window.scrollTo(0, 0);
    if (this.props.pageTitle) this.focusPending = true;
    this.focusHeading();
    ensureRegions();
    if (process.env.NODE_ENV !== "development") {
      document.addEventListener("contextmenu", (e) => {
        e.preventDefault();
      });
    }
  }

  componentDidUpdate(prevProps) {
    const { pageTitle } = this.props;
    if (pageTitle && pageTitle !== prevProps.pageTitle) this.focusPending = true;
    this.focusHeading();
  }

  focusHeading() {
    if (!this.focusPending) return;
    const heading = document.getElementById("page-title");
    if (heading && heading.textContent.trim()) {
      this.focusPending = false;
      // The h1 is one element across MainLayout routes. After browser Back or Forward it can
      // still hold focus from the last route change, and focus() on the focused element fires no
      // focus event, so nothing would be announced. Blur it first, so focus() is a real move.
      if (document.activeElement === heading) heading.blur();
      heading.focus();
    }
  }

  render() {
    const { toggle, trayRender } = this.props;
    let pageHeading;

    switch (this.props.pageTitle) {
      case "Assignments":
        if (this.props.course !== "") {
          pageHeading = [this.props.course, ", Section ", this.props.section];
        }
        break;
      case "Directions":
        pageHeading = this.props.assignmentName;
        break;
      case "Select Course and Section":
        pageHeading = "Select Course and Section";
        break;
      case "Language Set":
        pageHeading = this.props.assignmentName;
        break;

      default:
    }

    // Always a non-empty h1: Assignments deep links leave the course blank, and other pages have
    // no case above.
    const headingText = Array.isArray(pageHeading)
      ? pageHeading.join("")
      : pageHeading;
    if (!headingText || !String(headingText).trim()) {
      pageHeading = this.props.pageTitle;
    }

    return (
      <>
        <main id="main" tabIndex="-1" className="main">
          {typeof this.props.combinedWords == "object" &&
            Object.keys(this.props.combinedWords).length !== 0 && (
              <PhraseBuilder
                key={this.props.phraseBuilderToggle}
                dragInto={this.props.bottomGrid}
              />
            )}

          <div className="main__test">
            <div className="main__container">
              <h1
                id="page-title"
                tabIndex="-1"
                className="main__header main__container__title"
              >
                {pageHeading}
              </h1>
              <div className="main__container--body">
                <div className="main__body">{this.props.children}</div>
              </div>
            </div>
          </div>
          {toggle && <div className="tray__overlay" />}
          {trayRender && <Tray />}
        </main>
      </>
    );
  }
}

MainContainer.propTypes = {
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.node),
    PropTypes.node,
  ]).isRequired,
};

const mapStateToProps = (state) => ({
  bottomGrid: state.tray.bottomGrid,
  assignmentName: state.get.assignment.name,
  trayRender: state.tray.render,
  toggle: state.tray.toggle,
  phraseBuilderToggle: state.genericToggle.phraseBuilderToggle,
  combinedWords: state.combinedWords.combinedWordsList,
  course: state.mainContainer.course,
  section: state.mainContainer.section,
  pageTitle: state.mainContainer.pageTitle,
});

export default connect(mapStateToProps)(MainContainer);
