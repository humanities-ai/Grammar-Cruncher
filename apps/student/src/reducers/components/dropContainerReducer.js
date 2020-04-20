import { DragDropActions } from "../../actions/types";
const { UPDATE_DROPPED_ITEMS } = DragDropActions;

const initialState = {
  droppedItems: "",
};

export default function (state = initialState, action) {
  switch (action.type) {
    case UPDATE_DROPPED_ITEMS:
      if (action.payload !== "reset") {
        return {
          ...state,
          // droppedItems: [...state.droppedItems, action.payload],
          droppedItems: action.payload,
        };
      } else {
        return {
          ...state,
          droppedItems: [],
        };
      }
    default:
      return state;
  }
}
