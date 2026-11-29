import { create } from "zustand";

/**
 * The two board levels that are not in the route or the right panel store: the thread given the
 * window (⤢), and the board sliding over the work while it is folded. Module state, so the Esc
 * and B shortcuts read and step them outside React.
 */
interface BoardLevels {
  readonly threadFocus: boolean;
  readonly flyoutOpen: boolean;
}

export const useBoardLevels = create<BoardLevels>()(() => ({
  threadFocus: false,
  flyoutOpen: false,
}));

export function setThreadFocus(threadFocus: boolean) {
  useBoardLevels.setState({ threadFocus });
}

export function setBoardFlyoutOpen(flyoutOpen: boolean) {
  useBoardLevels.setState({ flyoutOpen });
}

export function closeBoardFlyout() {
  if (useBoardLevels.getState().flyoutOpen) setBoardFlyoutOpen(false);
}
