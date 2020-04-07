import { DragDropActions } from "../../actions/types";
const { UPDATE_DROPPED_ITEMS } = DragDropActions;

const initialState = {
  droppedItems: "test"
};

export default function(state = initialState, action) {
  switch (action.type) {
    case UPDATE_DROPPED_ITEMS:
      return {
        ...state,
        droppedItems: action.payload
      };
    default:
      return state;
  }
}
