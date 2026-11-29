import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useLocation, useNavigate, useRouter, type AnyRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ArrowLeftIcon, XIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useComposerDraftStore } from "../../composerDraftStore";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useClientSettings } from "../../hooks/useSettings";
import { useShownThreadRouteTarget } from "../../hooks/useShownThreadRouteTarget";
import { isEditableFocused } from "../../lib/editableFocus";
import { isPreviewFocused } from "../../lib/previewFocus";
import { isTerminalFocused } from "../../lib/terminalFocus";
import { cn } from "../../lib/utils";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import { selectThreadRightPanelState, useRightPanelStore } from "../../rightPanelStore";
import { registerCommands } from "../../shortcuts/dispatcher";
import { useProjects } from "../../state/entities";
import { resolveThreadRouteTarget, type ThreadRouteTarget } from "../../threadRoutes";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ThreadBoardPage, type BoardPlacement } from "./ThreadBoardPage";
import { useBoardStageTracking } from "./useBoardStageTracking";

// Below this width the window shows the board or the stage, not both.
const NARROW_WINDOW = 900;

/**
 * Frames upstream's `_chat` layout with the board on: the board on the left and the layout on a
 * stage beside it, so the board stays mounted across home, threads, drafts and pages.
 */
export function ThreadBoardFrame(props: { children: ReactNode }) {
  const threadBoardEnabled = useClientSettings((settings) => settings.threadBoardEnabled);
  return threadBoardEnabled ? <BoardAndStage>{props.children}</BoardAndStage> : props.children;
}

/**
 * Nothing on stage: the board fills the window. Something on stage: the board narrows to the
 * left, or steps aside on a narrow window or while the thread's right panel needs the room.
 */
function BoardAndStage(props: { children: ReactNode }) {
  const router = useRouter();
  const { shownTarget: target, modalOpen } = useShownThreadRouteTarget();
  const pathname = useLocation({ select: (location) => location.pathname });
  // Settings and Usage open as a modal over the page or thread behind them, which keeps its place.
  const [stagePathname, setStagePathname] = useState(() => (modalOpen ? "/" : pathname));
  if (!modalOpen && stagePathname !== pathname) setStagePathname(pathname);
  const hasProjects = useProjects().length > 0;
  const narrow = useMediaQuery({ max: NARROW_WINDOW });
  const panelThreadKey = useStagePanelThreadKey(target);
  const rightPanelOpen = useRightPanelStore(
    (state) =>
      panelThreadKey !== null &&
      selectThreadRightPanelState(state.byThreadKey, parseScopedThreadKey(panelThreadKey)).isOpen,
  );
  useBoardStageTracking(target);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the Esc shortcut for as long as the board is on
  useEffect(() => registerEscapeToBoard(router), [router]);

  const staged = target !== null || stagePathname !== "/";
  const placement: BoardPlacement | null = !hasProjects
    ? null
    : !staged
      ? "full"
      : narrow || rightPanelOpen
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
        // Zero wide, not hidden, beside the full board: the layout's fixed overlays (the voice
        // indicator) still show from in here.
        className={cn(
          "relative flex h-dvh min-w-0 flex-1 overflow-hidden",
          placement === "beside" &&
            "border-l [--workspace-titlebar-content-left:calc(var(--workspace-gutter-start)+var(--workspace-titlebar-control-size)+var(--workspace-titlebar-control-gap))]",
        )}
      >
        {props.children}
        {/* After the view: Electron applies drag regions in DOM order, so the view's draggable
            title bar would otherwise swallow clicks on this button. */}
        {withBoard ? (
          <StageCloseButton
            narrow={placement === "hidden"}
            escapeGoesBack={target !== null && !modalOpen}
          />
        ) : null}
      </div>
    </>
  );
}

function StageCloseButton(props: { narrow: boolean; escapeGoesBack: boolean }) {
  const gt = useGT();
  const navigate = useNavigate();
  const label = props.narrow
    ? gt("Back to the board")
    : props.escapeGoesBack
      ? gt("Close, back to the board (Esc)", {
          $context: "closes the thread or page beside the board",
        })
      : gt("Close, back to the board", { $context: "closes the page beside the board" });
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

/** The key the thread's right panel is stored under; a draft's is the thread it will become. */
function useStagePanelThreadKey(target: ThreadRouteTarget | null): string | null {
  const draftId = target?.kind === "draft" ? target.draftId : null;
  const draftThreadKey = useComposerDraftStore((store) => {
    const session = draftId === null ? null : store.getDraftSession(draftId);
    return session
      ? scopedThreadKey(scopeThreadRef(session.environmentId, session.threadId))
      : null;
  });
  return target?.kind === "server" ? scopedThreadKey(target.threadRef) : draftThreadKey;
}

function readStagePanelThreadRef(target: ThreadRouteTarget): ScopedThreadRef | null {
  if (target.kind === "server") return target.threadRef;
  const session = useComposerDraftStore.getState().getDraftSession(target.draftId);
  return session ? scopeThreadRef(session.environmentId, session.threadId) : null;
}

/**
 * Esc on a thread or draft goes back to the board once nothing else wants it: popups and
 * dialogs close themselves first, the find bar, a citation highlight and a text selection are
 * dismissed first, and a field with text lets go of focus first. Pages keep their own Esc.
 */
function registerEscapeToBoard(router: AnyRouter): () => void {
  return registerCommands(
    {},
    {
      observe: (event, consumed) => {
        if (consumed || event.repeat || event.isComposing || event.key !== "Escape") return;
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
        if (target === null) return;
        if (isTerminalFocused() || isPreviewFocused()) return;
        if (isCommandPaletteOpen() || isModelPickerOpen()) return;
        if (event.target instanceof Element && event.target.closest(POPUP_SELECTOR)) return;
        // These dismiss on Esc without claiming it, some of them after this observer runs.
        if (document.querySelector(DISMISSED_FIRST_SELECTOR) !== null) return;
        // A field with text takes the first Esc and lets go; an empty one passes it on.
        if (isEditableFocused(event.target) && fieldHasText(event.target)) {
          event.preventDefault();
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          return;
        }
        const selection = window.getSelection();
        if (selection !== null && !selection.isCollapsed) {
          selection.removeAllRanges();
          return;
        }
        // With the right panel open, Esc belongs to that level (the strip, in a later step).
        const panelRef = readStagePanelThreadRef(target);
        if (selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, panelRef).isOpen)
          return;
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        void router.navigate({ to: "/" });
      },
    },
  );
}

function fieldHasText(target: EventTarget | null) {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return target.value !== "";
  }
  return target instanceof Element && (target.textContent ?? "").trim() !== "";
}

const POPUP_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
const DISMISSED_FIRST_SELECTOR = "[data-thread-find-bar], [data-citation-highlighted]";
