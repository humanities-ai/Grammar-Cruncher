import React, { Component } from "react";
import { connect } from "react-redux";
import smoothscroll from "smoothscroll-polyfill";
import { updateDragClone } from "../../actions/pages/assignmentActions";
import { updateTrayToggle } from "../../actions/components/trayActions";
import Muuri from "muuri";
import {
  disableBodyScroll,
  enableBodyScroll,
  clearAllBodyScrollLocks
} from "body-scroll-lock";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { createPlaceholder } from "../../utils/dndUtils";
import uuid from "uuid";
import PropTypes from "prop-types";

class DragContainer extends Component {
  constructor(props) {
    super(props);
    this.state = { keepShadow: false };
  }
  dragContainer = React.createRef();
  container;
  grid;
  body;

  returnNested = () => {
    let node = document.getElementById("wordSpan");
    // let node2 = document.getElementById("nested");
    // console.log("the node is: " + node.innerHTML);

    if (node.style.backgroundColor !== "rgb(155, 158, 161)") {
      node.style.backgroundColor = "rgb(155, 158, 161)";
    } else {
      return;
    }

    // console.log("nested node: " + node.parentNode.appendChild(node2));
    // if (node.parentNode) {
    //   node.parentNode.appendChild(node);
    // }

    // let node = document.getElementById("nested");
    // if (node.parentNode) {
    //   node.parentNode.removeChild(node);
    // }
    // var sp2 = document.getElementById("nested");
    // console.log(sp2);
    // var sp1 = document.createElement("span");
    // sp1.id = "newSpan";
    // var sp1_content = document.createTextNode("NEW NODE.");
    // sp1.appendChild(sp1_content);
    // var parentDiv = sp2.parentNode;
    // parentDiv.replaceChild(sp1, sp2);
  };

  componentDidMount() {
    // console.log("this.props.list: " + this.props.list);
    const itemArray = [];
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
      dragSort: () => {
        return this.props.dragInto;
      },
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
        // console.log(item);
        itemArray.push(item._id);
        // console.log("this is the id of the word you grabbed: " + itemArray);
        //
        this.grid.hide([item]);
        for (let i = 0; i < itemArray.length; i++) {
          console.log(itemArray);
          console.log(item._id);

          if (itemArray[i] === item._id) {
            //not working....
            this.grid.remove(item, { removeElements: true });
            // console.log(item.getElement());
            // alert("there is a match!");
            // this.grid.remove(item._id, { removeElements: true });
            // this.grid.hide(item._id, {
            //   onFinish: function(item) {
            //     console.log(item);
            //     var items = item[0];
            //     this.grid.remove(items, { removeElements: true });
            //   }
            // });
          }
        }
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
        this.returnNested();
        // this.setState({ keepShadow: true });
        // let d_nested = document.getElementById("nested");
        // let throwawayNode = d_nested.removeChild(d_nested);
      });
  }

  componentWillUnmount() {
    //this.grid.destroy();
    this.grid.destroy(true);
    clearAllBodyScrollLocks();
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
      redirect: redirect ? newString : false
    };
  };

  render() {
    const { direction, labelKey, list } = this.props;
    // console.log(list[0].posid);
    // console.log(list);

    return (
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
                onKeyUp={this.handleKeyPress}>
                <div className={"dnd__draggable-item"}>
                  <div className='dnd__draggable-container'>
                    <FontAwesomeIcon
                      className='dnd__draggable-icon'
                      icon='grip-vertical'
                    />

                    <div id='nested'>
                      {/* <span>{this.state.keepShadow ? word : ""}</span> */}
                      <span id='wordSpan'>{word}</span>
                    </div>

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
  dragInto: []
};

DragContainer.propTypes = {
  controlSearchUpdate: PropTypes.func,
  direction: PropTypes.oneOf(["row", "column"]),
  dragInto: PropTypes.array,
  labelKey: PropTypes.string,
  list: PropTypes.array.isRequired
};

const mapDispatchToProps = (dispatch) => ({
  updateTrayToggle: (value) => dispatch(updateTrayToggle(value)),
  updateDragClone: (value) => dispatch(updateDragClone(value))
});

export default connect(null, mapDispatchToProps)(DragContainer);
