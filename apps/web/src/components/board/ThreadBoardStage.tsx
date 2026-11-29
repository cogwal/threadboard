import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useLocation, useNavigate, useRouter, type AnyRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ArrowLeftIcon, XIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";

import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { isEditableFocused } from "../../lib/editableFocus";
import { isPreviewFocused } from "../../lib/previewFocus";
import { isTerminalFocused } from "../../lib/terminalFocus";
import { cn } from "../../lib/utils";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import { selectThreadRightPanelState, useRightPanelStore } from "../../rightPanelStore";
import { registerCommands } from "../../shortcuts/dispatcher";
import { useProjects } from "../../state/entities";
import { resolveThreadRouteRef, type ThreadRouteTarget } from "../../threadRoutes";
import { isAppModalPage } from "../sidebar/mainAppLocation";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ThreadBoardPage, type BoardPlacement } from "./ThreadBoardPage";
import { useBoardStageTracking } from "./useBoardStageTracking";

// Below this width the window shows the board or the stage, not both.
const NARROW_WINDOW = 900;

/**
 * The board and the stage beside it. The `_chat` layout renders every view (a thread, a draft, a
 * page) as this component's children, so the board stays mounted while you move between them.
 * Nothing on stage: the board fills the window. Something on stage: the board narrows to the
 * left, and Esc or the stage's close button goes back to the board.
 */
export function ThreadBoardStage(props: {
  target: ThreadRouteTarget | null;
  modalOpen: boolean;
  children: ReactNode;
}) {
  const { target, modalOpen } = props;
  const router = useRouter();
  const onHome = useLocation({ select: (location) => location.pathname === "/" });
  const hasProjects = useProjects().length > 0;
  const narrow = useMediaQuery({ max: NARROW_WINDOW });
  useBoardStageTracking(target);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the Esc shortcut for as long as the board is on
  useEffect(() => registerEscapeToBoard(router), [router]);

  // Settings and Usage open as a modal over what is behind them: a thread, or the board alone.
  const staged = target !== null || (!modalOpen && !onHome);
  const placement: BoardPlacement | null = !hasProjects
    ? null
    : !staged
      ? "full"
      : narrow
        ? "hidden"
        : "beside";
  const withBoard = placement === "beside" || placement === "hidden";
  const stageCardKey = target?.kind === "server" ? scopedThreadKey(target.threadRef) : null;
  return (
    <>
      {placement === null ? null : (
        <ThreadBoardPage placement={placement} stageCardKey={stageCardKey} inert={modalOpen} />
      )}
      <div
        data-board-stage=""
        // Views pad their title bar for a collapsed sidebar's toggle; the close button takes its
        // place, and the variable below sizes the gap for it.
        data-sidebar-state={withBoard ? "collapsed" : undefined}
        className={cn(
          "relative flex h-dvh min-w-0 flex-1",
          placement === "full" && "hidden",
          placement === "beside" &&
            "border-l [--workspace-titlebar-content-left:calc(var(--workspace-gutter-start)+var(--workspace-titlebar-control-size)+var(--workspace-titlebar-control-gap))]",
        )}
      >
        {withBoard ? <StageCloseButton narrow={placement === "hidden"} /> : null}
        {props.children}
      </div>
    </>
  );
}

function StageCloseButton(props: { narrow: boolean }) {
  const gt = useGT();
  const navigate = useNavigate();
  const label = props.narrow
    ? gt("Back to the board")
    : gt("Close, back to the board (Esc)", {
        $context: "closes the thread or page beside the board",
      });
  return (
    <div
      className={cn(
        "absolute top-(--workspace-controls-top) z-20 flex h-(--workspace-topbar-height) items-center [-webkit-app-region:no-drag]",
        props.narrow ? "left-(--workspace-controls-left)" : "left-(--workspace-gutter-start)",
      )}
    >
      <SharedTooltipTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={label}
            onClick={() => void navigate({ to: "/" })}
          />
        }
        label={label}
        side="bottom"
      >
        {props.narrow ? <ArrowLeftIcon /> : <XIcon />}
      </SharedTooltipTrigger>
    </div>
  );
}

/**
 * Esc on the stage goes back to the board once every other scope passed on it: popups and
 * dialogs close themselves first, and a field, the terminal or a preview keeps its Esc.
 */
function registerEscapeToBoard(router: AnyRouter): () => void {
  return registerCommands(
    {},
    {
      observe: (event, consumed) => {
        if (consumed || event.repeat || event.isComposing || event.key !== "Escape") return;
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const { pathname } = router.state.location;
        // Settings and Usage close on Esc themselves; the pull requests page already leaves on it.
        if (pathname === "/" || pathname === "/pull-requests" || isAppModalPage(pathname)) return;
        if (isEditableFocused(event.target) || isTerminalFocused() || isPreviewFocused()) return;
        if (isCommandPaletteOpen() || isModelPickerOpen()) return;
        if (event.target instanceof Element && event.target.closest(POPUP_SELECTOR)) return;
        // With the right panel open, Esc belongs to that level (the strip, in a later step).
        const threadRef = resolveThreadRouteRef(router.state.matches.at(-1)?.params ?? {});
        if (
          selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef).isOpen
        )
          return;
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        void router.navigate({ to: "/" });
      },
    },
  );
}

const POPUP_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
