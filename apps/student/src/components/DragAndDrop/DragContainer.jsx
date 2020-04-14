import React, { Component } from "react";
import { connect } from "react-redux";
import smoothscroll from "smoothscroll-polyfill";
import { updateDragClone } from "../../actions/pages/assignmentActions";
import { updateTrayToggle } from "../../actions/components/trayActions";
import { updateDroppedItems } from "../../actions/components/dragDropActions";
import { updateCombinedWords } from "../../actions/components/combinedWordActions";
import { updateGenericToggle } from "../../actions/components/genericToggle";

import Muuri from "muuri";
import {
  disableBodyScroll,
  enableBodyScroll,
  clearAllBodyScrollLocks,
} from "body-scroll-lock";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { createPlaceholder } from "../../utils/dndUtils";
import uuid from "uuid";
import PropTypes from "prop-types";

class DragContainer extends Component {
  constructor(props) {
    super(props);
    this.state = { isToggleOn: false };
    this.handleClick = this.handleClick.bind(this);
    this.state = { showContainer: false };
  }

  dismiss() {
    this.props.unmountMe();
  }

  dragContainer = React.createRef();
  dragContainer2 = React.createRef();

  container;
  grid;
  body;

  createGrid() {
    this.body = document.getElementsByTagName("body");
    this.container = document.getElementById("tray-container");
    const { updateDragClone, updateTrayToggle } = this.props;
    let initMove = true;
    smoothscroll.polyfill();

    this.grid = new Muuri(this.dragContainer.current, {
      items: ".dnd__item",
      dragEnabled: true,
      dragContainer: document.body,
      dragSortHeuristics: {
        sortInterval: 10,
      },
      dragPlaceholder: {
        enabled: true,
        duration: 400,
        easing: "ease-out",
        createElement() {
          return createPlaceholder();
        },
      },
      dragSort: () => {
        return this.props.dragInto;
      },
      dragSortPredicate: (item) => {
        const dragResult = Muuri.ItemDrag.defaultSortPredicate(item, {
          actions: "swap",
          threshold: 50,
        });

        if (dragResult) {
          if (dragResult.index === dragResult.grid._items.length - 1) {
            return false;
          } else if (dragResult.index === -1) {
            return {
              ...dragResult,
              index: dragResult.grid._items.length - 1,
            };
          } else {
            return dragResult;
          }
        }
      },
    })
      .on("dragMove", (item, event) => {
        if (event.distance >= 10 && initMove) {
          if (updateTrayToggle) {
            updateTrayToggle(true);
            disableBodyScroll(this.body);
          }
          initMove = false;
        }
        if (!initMove) {
          const containerRect = this.container.getBoundingClientRect();

          if (
            containerRect.top + 50 > event.clientY &&
            containerRect.top - 15 < event.clientY
          ) {
            const intensity = Math.floor(
              event.clientY - (containerRect.top - 15)
            );
            this.autoScroll = true;
            this.handleScroll(-10, intensity);
          } else if (
            containerRect.bottom - 50 < event.clientY &&
            containerRect.bottom + 15 > event.clientY
          ) {
            const intensity = Math.floor(
              containerRect.bottom + 15 - event.clientY
            );
            this.autoScroll = true;
            this.handleScroll(10, intensity);
          } else if (this.autoScroll) {
            this.autoScroll = false;
            this.handleScroll(null, null, true);
          }
        }
      })
      .on("send", (data) => {
        const cloneMap = {};
        cloneMap[data.item._id] = {
          item: data.item,
          grid: data.fromGrid,
          index: data.fromIndex,
        };
        updateDragClone(cloneMap);
      })
      .on("dragEnd", (item, e) => {
        let elemInner = item._element.innerText;
        this.props.updateDroppedItems(elemInner);
        this.props.updateGenericToggle();

        if (e.distance < 10) {
          // workaround to capture click - if the item didn't move, search the dictionary
          const { controlSearchUpdate } = this.props;
          if (controlSearchUpdate) {
            // 'data-redirect' is used to replace the dictionary lookup target
            const redirect = item._element.getAttribute("data-redirect");
            if (redirect === "false") {
              controlSearchUpdate(item._element.innerText);
            } else {
              controlSearchUpdate(`${item._element.innerText}[${redirect}]`);
            }
          }
        } else {
          setTimeout(() => {
            updateTrayToggle(false);
            enableBodyScroll(this.body);
          }, 520);
        }
        initMove = true;
        this.autoScroll = false;
        this.handleScroll(null, null, true);
      });

    // const getItems = this.grid.getItems();
    // if (this.state.theIntialGridItems === undefined) {
    //   this.setState({
    //     theIntialGridItems: getItems,
    //   });
    // }

    // let items = [];
    // getItems.map((item) => {
    //   if (item._element.innerText) {
    //     items = [...items];
    //   }
    //   return items;
    // });
  }

  handleClick() {
    this.setState((state) => ({
      isToggleOn: !state.isToggleOn,
    }));
  }

  destroyGrid() {
    this.grid.destroy();
  }

  componentDidMount() {
    console.log("Drag Container mounted.");

    this.createGrid();
  }

  componentWillUnmount() {
    // this.grid.destroy(true);
    clearAllBodyScrollLocks();
    console.log("Drag Container unmounted.");
  }

  componentDidUpdate() {
    this.createGrid();
    // this.props.updateGenericToggle(true);
    console.log("Drag Container updated.");
  }

  handleScroll = (dir, time, clear = false) => {
    if (clear) {
      return clearInterval(this.handleScroll.instance);
    } else {
      if (this.handleScroll.instance) {
        clearInterval(this.handleScroll.instance);
      }

      this.handleScroll.instance = setInterval(() => {
        this.container.scrollBy(0, dir);
      }, time);
    }
  };

  handleKeyPress = (e) => {
    if (e.which === 13 && e.altKey) {
      const { controlSearchUpdate } = this.props;
      controlSearchUpdate(e.target.innerText);
    }
  };

  handleMouseDownEvent = (event) => {
    // console.log(event.target.style.color);
    let innerWordText = event.target.innerText;
    // let innerWords = [];
    // event.target.style.color = "red";
    if (event.shiftKey) {
      this.setState({ showContainer: true });
      // this.props.updateGenericToggle();
      // console.log(innerWordText);
      this.props.updateCombinedWords(innerWordText);
    }
  };

  wordParser = (selectedWord) => {
    let redirect = false;
    let displayWord = "";
    let newString = "";

    for (let i = 0; i < selectedWord.length; i++) {
      // if (selectedWord[i] !== " ") {
      //   newString += selectedWord[i];
      //   continue;
      // }
      if (redirect === true && selectedWord[i] !== "]") {
        newString += selectedWord[i];
        continue;
      }

      if (selectedWord[i] === "[") {
        redirect = true;
        continue;
      } else if (selectedWord[i] !== "]") {
        displayWord += selectedWord[i];
      }
    }

    return {
      word: displayWord,
      redirect: redirect ? newString : false,
    };
  };

  render() {
    let newStyle = this.props.droppedItems ? "newStyle" : "";
    const classes = `dnd__draggable-item ${newStyle}`;
    // console.log(this.state.componentData);
    // console.log(this.state.gridItems);
    console.log(this.props.genericToggle);

    const { direction, labelKey, list } = this.props;

    return (
      <>
        <div className={`dnd__${direction}`}>
          <div ref={this.dragContainer} className='dnd__drag-grid'>
            {list.map((item, index) => {
              let word, redirect;
              if (typeof item === "string") {
                const wordInfo = this.wordParser(item);
                word = wordInfo.word;
                redirect = wordInfo.redirect;
              } else {
                word = item[labelKey];
                redirect = false;
              }

              return (
                <article
                  className='dnd__item'
                  data-type='draggable'
                  data-redirect={redirect}
                  key={uuid()}
                  tabIndex='0'
                  onKeyUp={this.handleKeyPress}
                  onMouseDown={this.handleMouseDownEvent}>
                  <div className={classes}>
                    <div className='dnd__draggable-container'>
                      <FontAwesomeIcon
                        className='dnd__draggable-icon'
                        icon='grip-vertical'
                      />
                      <div id='nested'>
                        <span id='wordSpan'>{word}</span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
            {this.state.showContainer && (
              <article
                className='dnd__item'
                data-type='draggable'
                data-redirect={false}
                key={uuid()}
                tabIndex='0'
                onKeyUp={this.handleKeyPress}>
                <div className={classes}>
                  <div className='dnd__draggable-container'>
                    <FontAwesomeIcon
                      className='dnd__draggable-icon'
                      icon='grip-vertical'
                    />
                    <div id='nested'>
                      <span id='wordSpan'>{this.props.combinedWords}</span>
                    </div>
                  </div>
                </div>
              </article>
            )}
            {/* <DropContainer /> */}
          </div>
        </div>
      </>
    );
  }
}

DragContainer.defaultProps = {
  direction: "row",
  dragInto: [],
};

DragContainer.propTypes = {
  controlSearchUpdate: PropTypes.func,
  direction: PropTypes.oneOf(["row", "column"]),
  dragInto: PropTypes.array,
  labelKey: PropTypes.string,
  list: PropTypes.array.isRequired,
};

const mapStateToProps = (state) => ({
  whichCourse: state.route.courseID,
  combinedWords: state.combinedWords.combinedWordsList,
  genericToggle: state.genericToggle.genericToggle,

  // droppedItems: state.dropContainer.droppedItems,
});

const mapDispatchToProps = (dispatch) => ({
  updateTrayToggle: (value) => dispatch(updateTrayToggle(value)),
  updateDragClone: (value) => dispatch(updateDragClone(value)),
  updateDroppedItems: (value) => dispatch(updateDroppedItems(value)),
  updateCombinedWords: (value) => dispatch(updateCombinedWords(value)),
  updateGenericToggle: (value) => dispatch(updateGenericToggle(value)),
});

export default connect(mapStateToProps, mapDispatchToProps)(DragContainer);
