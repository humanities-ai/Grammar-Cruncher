import { DragDropActions } from "../types";
const { UPDATE_DROPPED_ITEMS } = DragDropActions;

export const updateDroppedItems = (payload) => ({
  type: UPDATE_DROPPED_ITEMS,
  payload
});
