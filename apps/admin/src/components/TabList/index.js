import React, { Component } from "react";
import uuid from "uuid";
import PropTypes from "prop-types";

class TabList extends Component {
  state = {};

  componentDidMount() {
    const { children } = this.props;
    const list = [];
    document.addEventListener("keydown", this.handleTab);
    children.map((item, index) =>
      list.push({
        tabID: uuid(),
        sectionID: uuid(),
        selected: index === 0 ? true : false,
        tabIndex: index === 0 ? "0" : "-1"
      })
    );
    this.setState({ list, index: 0 });
  }

  componentWillUnmount() {
    document.removeEventListener("keydown", this.handleTab);
  }

  handleTab = e => {
    const key = e.which || e.keyCode;
    const direction = this.handleDirection(key);

    if (direction) {
      this.state.list.map(item => {
        if (item.tabID === document.activeElement.id) {
          return this.handleKeyNav(direction);
        }
        return undefined;
      });
    }
  };

  handleDirection = key => {
    switch (key) {
      case 37:
        return -1;
      case 39:
        return 1;
      case 40:
        return 1;
      case 38:
        return -1;
      default:
        return false;
    }
  };

  handleKeyNav = direction => {
    const index = this.handleIndex(direction);

    this.setState({ index }, () => this.handleShowSection(this.state.index));
  };

  handleIndex = direction => {
    const { list, index } = this.state;

    if (list.length - 1 < index + direction) {
      return index;
    } else if (0 > index + direction) {
      return index;
    } else {
      return index + direction;
    }
  };

  handleShowSection = index => {
    this.setState({
      list: this.state.list.map((item, i) => {
        if (i === index) {
          return {
            ...item,
            selected: true,
            tabIndex: "0"
          };
        }

        return {
          ...item,
          selected: false,
          tabIndex: "-1"
        };
      })
    });
  };

  render() {
    const { children, tabHeaders } = this.props;
    const { list } = this.state;

    return (
      <div className="shadow--small tablist">
        <ul role="tablist" className="tablist__header">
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
