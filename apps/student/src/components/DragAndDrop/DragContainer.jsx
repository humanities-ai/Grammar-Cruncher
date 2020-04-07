import React, { Component } from "react";
import { connect } from "react-redux";
import smoothscroll from "smoothscroll-polyfill";
import { updateDragClone } from "../../actions/pages/assignmentActions";
import { updateTrayToggle } from "../../actions/components/trayActions";
import { updateDroppedItems } from "../../actions/components/dragDropActions";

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
    this.state = { draggableItemColor: "orange" };
    this.handleClick = this.handleClick.bind(this);
    this.state = { theIntialGridItems: undefined };
    this.state = { text: undefined };
  }
  dragContainer = React.createRef();
  container;
  grid;
  body;

  createGrid() {
    // this.handleClick();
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
        // let test = this.grid._items[0]._id;
        if (e.distance < 10) {
          const { controlSearchUpdate } = this.props;
          if (controlSearchUpdate) {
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

    const getItems = this.grid.getItems();
    if (this.state.theIntialGridItems === undefined) {
      this.setState({
        theIntialGridItems: getItems,
      });
    }

    let items = [];
    getItems.map((item) => {
      if (item._element.innerText) {
        items = [...items];
      }
      return items;
    });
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
    this.createGrid();
    // console.log(this.props.whichCourse);
  }

  /*

  componentDidMount() {
    // array to hold initial item objects
    // const initialItemsArray = [];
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
        sortInterval: 10
      },
      dragPlaceholder: {
        enabled: true,
        duration: 400,
        easing: "ease-out",
        createElement() {
          return createPlaceholder();
        }
      },
      visibleStyles: {
        opacity: 1,
        transform: "scale(1)"
      },
      hiddenStyles: {
        opacity: 0,
        transform: "scale(0.5)"
      },
      dragCssProps: {
        touchAction: "none",
        userSelect: "none",
        userDrag: "none",
        tapHighlightColor: "rgba(0, 0, 0, 0)",
        touchCallout: "none",
        contentZooming: "none"
      },
      dragSort: () => {
        return this.props.dragInto;
      },
      // dragStartPredicate: (item, event) => {
      //   const a = this.grid._items;
      // },
      dragSortPredicate: (item) => {
        const dragResult = Muuri.ItemDrag.defaultSortPredicate(item, {
          actions: "swap",
          threshold: 50
        });

        if (dragResult) {
          if (dragResult.index === dragResult.grid._items.length - 1) {
            return false;
          } else if (dragResult.index === -1) {
            return {
              ...dragResult,
              index: dragResult.grid._items.length - 1
            };
          } else {
            return dragResult;
          }
        }
      }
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
          index: data.fromIndex
        };
        updateDragClone(cloneMap);
      })
      .on("dragEnd", (item, e) => {
        // this.handleClick();
        // this.setState({ draggableItemColor: "black" });
        // let itemDragged = item;
        // console.log(itemDragged);
        // allGridItems.push(itemDragged);
        // console.log(allGridItems);
        // console.log(initialItemsArray);

        // console.log(this.grid._items);
        // console.log(initialItemsArray);

        // this.returnNested();
        // initialItemsArray.push(item._id);
        // console.log(initialItemsArray);
        // console.log("this is the id of the word(s) you grabbed: " + initialItemsArray);
        // this.grid.hide([item]);

        // start loop
        // for (let i = 0; i < initialItemsArray.length; i++) {
        //   // console.log(initialItemsArray);
        //   // console.log(item._id);

        //   if (initialItemsArray[i] === item._id) {
        //     // console.log(item.getElement());
        //     // alert("there is a match!");
        //     // this.grid.remove(item._id, { removeElements: true });
        //     // this.grid.hide(item._id, {
        //     //   onFinish: function(item) {
        //     //     console.log(item);
        //     //     var items = item[0];
        //     //     this.grid.remove(items, { removeElements: true });
        //     //   }
        //     // });
        //   }
        // }
        if (e.distance < 10) {
          const { controlSearchUpdate } = this.props;
          if (controlSearchUpdate) {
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
        // this.setState({ keepShadow: true });
      });
    // this.grid_items will give us the initial draggable containers on the
    // grid along with their respective IDs
    // initialItemsArray.push(this.grid._items);
    // console.log(initialItemsArray);
    // console.log(this.grid._items);

    // console.log(this.grid._items[0]._id);

    // let a = this.state.initialItemsArray.slice();
    // this.theIntialGridItems = this.grid._items;
    // this.setState({ theIntialGridItems: this.grid._items });

    // this.b = "hello";
    // console.log(a);

    // this.setState({ initialItemsArray: a });
    // console.log(this.state.initialItemsArray);
    // this.handleInitialItemsArrayUpdate(this.grid._items);
    // var allItems = this.grid.getItems();
    // console.log(allItems);
    // const allGridItems = this.grid._items;
    // console.log(allGridItems);
    // for (let i = 0; i < allGridItems.length; i++) {
    //   if (allGridItems[i]._id === 18) {
    //     // console.log("there is an item with an id of 18");
    //   }
    // }
    // this.setState({ draggableItemColor: "blue" });
    // console.log(this.grid._items[1]);
  }

  /*

  // componentWillUnmount() {
  //   //this.grid.destroy();
  //   this.grid.destroy(true);
  //   clearAllBodyScrollLocks();
  // }

  */

  componentDidUpdate() {
    this.createGrid();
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

  handleModifierKey = (e) => {
    let key;
    let isShift;
    if (window.event) {
      key = window.event.keyCode;
      isShift = !!window.event.shiftKey;
    } else {
      key = e.which;
      isShift = !!e.shiftKey;
    }
    if (isShift) {
      switch (key) {
        case 16:
          break;
        default:
          alert("testing modifier key press");
          break;
      }
    }
  };

  handleMouseDownEvent = (event) => {
    if (event.shiftKey) {
      alert("The SHIFT key was pressed!");
      this.handleClick();
    }
  };

  wordParser = (selectedWord) => {
    let redirect = false;
    let displayWord = "";
    let newString = "";

    for (let i = 0; i < selectedWord.length; i++) {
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
    let newStyle;
    if (this.props.droppedItems === "makeDarker") {
      newStyle = "newStyle";
    }

    // let newStyle = this.state.isToggleOn ? "newStyle" : "";
    // let newStyle = "newStyle";
    const classes = `dnd__draggable-item ${newStyle}`;
    // this.handleClick();

    // console.log(this.state.componentData);
    // console.log(this.state.gridItems);
    // this.handleModifierKey();

    const { direction, labelKey, list } = this.props;
    // console.log(list[0].posid);
    // console.log(list);

    // const something = (event) => {
    //   console.log(event.style);
    // };

    return (
      <div className={`dnd__${direction}`}>
        <div ref={this.dragContainer} className='dnd__drag-grid'>
          {list.map((item, index) => {
            let word, redirect;
            // maps from items which are objects with keys - posid and spelling
            if (typeof item === "string") {
              const wordInfo = this.wordParser(item);
              word = wordInfo.word;
              redirect = wordInfo.redirect;
            } else {
              word = item[labelKey];
              // grabs the words in mapped list
              // console.log(word);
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
                // onKeyPress={this.handleModifierKey}
                onMouseDown={this.handleMouseDownEvent}>
                <div
                  className={classes}
                  // style={{
                  //   backgroundColor: { test }
                  // }}
                  // style={{ backgroundColor: "black" }}
                >
                  <div className='dnd__draggable-container'>
                    <FontAwesomeIcon
                      className='dnd__draggable-icon'
                      icon='grip-vertical'
                    />

                    <div id='nested'>
                      <span id='wordSpan'>{word}</span>
                    </div>

                    {/* <span>{this.state.keepShadow ? word : ""}</span> */}

                    {/* <div
                      style={{ display: this.state.keepShadow ? "none" : "" }}>
                      <span>{word}</span>
                    </div> */}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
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
  // droppedItems: state.dropContainer.droppedItems,
});

const mapDispatchToProps = (dispatch) => ({
  updateTrayToggle: (value) => dispatch(updateTrayToggle(value)),
  updateDragClone: (value) => dispatch(updateDragClone(value)),
  updateDroppedItems: (value) => dispatch(updateDroppedItems(value)),
});

export default connect(mapStateToProps, mapDispatchToProps)(DragContainer);
