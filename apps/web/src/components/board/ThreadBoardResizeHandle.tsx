import { useGT } from "gt-react";
import type { KeyboardEvent } from "react";

import { useResizeDrag } from "../../hooks/useResizeDrag";
import { setBoardBesideWidth, useBoardView } from "./boardViewStore";
import { BOARD_STAGE_WIDTH, resolveBesideMaxWidth, resolveBoardWidth } from "./threadBoard.logic";

/** The board sizes itself from this property beside the stage (ThreadBoardPage). */
export const BOARD_BESIDE_WIDTH_PROPERTY = "--board-beside-width";

const KEY_STEP = 16;

/**
 * The edge between the board and the stage: drag it (or use the arrow keys) to resize the board,
 * double-click it to go back to the board's share of the window. While dragging, the width is
 * written straight to the board; `onDragWidth` hears each step so lanes can fold as it goes.
 */
export function ThreadBoardResizeHandle(props: { onDragWidth: (width: number | null) => void }) {
  const gt = useGT();
  const besideWidth = useBoardView((view) => view.besideWidth);
  const viewportWidth = typeof window === "undefined" ? 0 : window.innerWidth;
  const width = resolveBoardWidth(viewportWidth, "beside", besideWidth);
  const {
    ref: dragRef,
    cancel: _cancel,
    refresh: _refresh,
    ...pointerHandlers
  } = useResizeDrag<HTMLDivElement>((event) => {
    const board = event.currentTarget.parentElement;
    if (board === null) return null;
    const startWidth = board.getBoundingClientRect().width;
    return {
      width: startWidth,
      edge: "right",
      // Read at pointer-down: the window can have changed since the last render.
      bounds: { min: BOARD_STAGE_WIDTH.min, max: resolveBesideMaxWidth(window.innerWidth) },
      resize(next) {
        board.style.setProperty(BOARD_BESIDE_WIDTH_PROPERTY, `${next}px`);
        props.onDragWidth(next);
        return next;
      },
      finish(finalWidth, moved) {
        if (moved) setBoardBesideWidth(Math.round(finalWidth));
      },
      cleanup() {
        // React owns the property again: the stored width, or none.
        const stored = useBoardView.getState().besideWidth;
        if (stored === undefined) board.style.removeProperty(BOARD_BESIDE_WIDTH_PROPERTY);
        else board.style.setProperty(BOARD_BESIDE_WIDTH_PROPERTY, `${stored}px`);
        props.onDragWidth(null);
      },
    };
  });
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? KEY_STEP : event.key === "ArrowLeft" ? -KEY_STEP : 0;
    if (step === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const current = resolveBoardWidth(
      window.innerWidth,
      "beside",
      useBoardView.getState().besideWidth,
    );
    const max = resolveBesideMaxWidth(window.innerWidth);
    setBoardBesideWidth(Math.min(max, Math.max(BOARD_STAGE_WIDTH.min, current + step)));
  };
  const label = gt("Resize the board");
  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuenow={Math.round(width)}
      aria-valuemin={BOARD_STAGE_WIDTH.min}
      aria-valuemax={resolveBesideMaxWidth(viewportWidth)}
      tabIndex={0}
      data-board-resize-handle=""
      onKeyDown={onKeyDown}
      onDoubleClick={() => setBoardBesideWidth(undefined)}
      ref={dragRef}
      {...pointerHandlers}
      // After the header in the DOM: Electron applies drag regions in DOM order.
      className="group absolute inset-y-0 right-0 z-30 w-1.5 cursor-col-resize touch-none outline-none select-none [-webkit-app-region:no-drag] any-pointer-coarse:w-3"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 w-px bg-transparent transition-colors duration-150 group-hover:bg-primary/60 group-focus-visible:bg-primary/60 group-active:bg-primary/60"
      />
    </div>
  );
}
