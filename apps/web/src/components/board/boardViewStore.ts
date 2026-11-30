import * as Schema from "effect/Schema";
import { create } from "zustand";

import { getLocalStorageItem, setLocalStorageItem } from "../../hooks/useLocalStorage";

// How this device likes to see the board, kept between visits.
export const BOARD_VIEW_KEY = "t3code:board:view";
const StoredBoardView = Schema.Struct({
  /** Project group keys the board is narrowed to; empty shows every project. */
  projectFilter: Schema.Array(Schema.String),
  /** Project group keys whose swimlane is folded to its header. */
  collapsedProjects: Schema.Array(Schema.String),
  /** The width dragged for the board beside the stage; unset follows the window. */
  besideWidth: Schema.optional(Schema.Finite),
});
type BoardView = typeof StoredBoardView.Type;

export function readStoredBoardView(): BoardView {
  const fallback: BoardView = { projectFilter: [], collapsedProjects: [] };
  try {
    return getLocalStorageItem(BOARD_VIEW_KEY, StoredBoardView) ?? fallback;
  } catch {
    return fallback;
  }
}

export const useBoardView = create<BoardView>()(() => readStoredBoardView());

function save(change: Partial<BoardView>) {
  useBoardView.setState(change);
  try {
    setLocalStorageItem(BOARD_VIEW_KEY, useBoardView.getState(), StoredBoardView);
  } catch {
    // Storage can be unavailable (private windows); the choice then lasts for this session only.
  }
}

const toggled = (keys: ReadonlyArray<string>, key: string) =>
  keys.includes(key) ? keys.filter((candidate) => candidate !== key) : [...keys, key];

export function toggleBoardProjectFilter(projectKey: string) {
  save({ projectFilter: toggled(useBoardView.getState().projectFilter, projectKey) });
}

export function clearBoardProjectFilter() {
  save({ projectFilter: [] });
}

export function toggleBoardSwimlane(projectKey: string) {
  save({ collapsedProjects: toggled(useBoardView.getState().collapsedProjects, projectKey) });
}

export function setBoardBesideWidth(width: number | undefined) {
  save({ besideWidth: width });
}
