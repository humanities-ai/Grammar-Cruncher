import React, { Component } from "react";
import uuid from "uuid";
import PropTypes from "prop-types";

class TabList extends Component {
  state = {};

  componentDidMount() {
    const { children } = this.props;
    const list = children.map((item, index) => ({
      tabID: uuid(),
      sectionID: uuid(),
      selected: index === 0,
      tabIndex: index === 0 ? "0" : "-1"
    }));
    this.setState({ list, index: 0 });
  }

  // Arrow keys on the tablist (not the document) move focus and selection together.
  handleKeyDown = e => {
    const { list, index } = this.state;
    let next;

    switch (e.key) {
      case "ArrowRight":
      case "Right":
        next = (index + 1) % list.length;
        break;
      case "ArrowLeft":
      case "Left":
        next = (index - 1 + list.length) % list.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = list.length - 1;
        break;
      default:
        return;
    }

    e.preventDefault();
    this.handleShowSection(next, () => {
      const tab = document.getElementById(this.state.list[next].tabID);
      if (tab) {
        tab.focus();
      }
    });
  };

  handleShowSection = (index, callback) => {
    this.setState(
      {
        index,
        list: this.state.list.map((item, i) => ({
          ...item,
          selected: i === index,
          tabIndex: i === index ? "0" : "-1"
        }))
      },
      callback
    );
  };

  render() {
    const { children, tabHeaders } = this.props;
    const { list } = this.state;

    return (
      <div className="shadow--small tablist">
        <ul
          role="tablist"
          className="tablist__header"
          onKeyDown={this.handleKeyDown}
        >
          {children.map(
            (item, index) =>
              list && (
                <li
                  role="presentation"
                  key={list[index].tabID}
                  className="tablist__list-item"
                >
                  <button
                    type="button"
                    id={list[index].tabID}
                    role="tab"
                    aria-controls={list[index].sectionID}
                    aria-selected={list[index].selected}
                    tabIndex={list[index].tabIndex}
                    onClick={() => this.handleShowSection(index)}
                    className="tablist__btn"
                  >
                    {tabHeaders[index]}
                  </button>
                </li>
              )
          )}
        </ul>
        {this.props.children.map(
          (item, index) =>
            list && (
              <section
                id={list[index].sectionID}
                role="tabpanel"
                aria-labelledby={list[index].tabID}
                className={`
                  tablist__section
                  ${list[index].selected ? "" : "display-none"}
                `}
                key={list[index].sectionID}
              >
                {item}
              </section>
            )
        )}
      </div>
    );
  }
}

TabList.propTypes = {
  tabHeaders: PropTypes.array.isRequired
};

export default TabList;
