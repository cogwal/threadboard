import { parseScopedThreadKey, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useMatches, useNavigate, useRouter, type AnyRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ArrowLeftIcon, Maximize2Icon, Minimize2Icon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useComposerDraftStore } from "../../composerDraftStore";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useClientSettings } from "../../hooks/useSettings";
import { useShownThreadRouteTarget } from "../../hooks/useShownThreadRouteTarget";
import { isEditableFocused } from "../../lib/editableFocus";
import { isBrowserSurfaceFocused } from "../../lib/previewFocus";
import { surfaceShortcutKey } from "../../lib/surfaceShortcutKey";
import { isTerminalFocused } from "../../lib/terminalFocus";
import { cn } from "../../lib/utils";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "../../rightPanelLayout";
import { selectThreadRightPanelState, useRightPanelStore } from "../../rightPanelStore";
import { registerCommands } from "../../shortcuts/dispatcher";
import { threadShortcutContext } from "../Sidebar.logic";
import { isAppModalPage } from "../sidebar/mainAppLocation";
import { useProjects } from "../../state/entities";
import { resolveThreadRouteTarget, type ThreadRouteTarget } from "../../threadRoutes";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import {
  closeBoardFlyout,
  setBoardFlyoutOpen,
  setThreadFocus,
  useBoardLevels,
} from "./boardLevels";
import { keybindingClaims, registerFlyoutShortcutGuard, surfaceLauncherClaims } from "./boardKeys";
import { ThreadBoardPage, type BoardPlacement } from "./ThreadBoardPage";
import { startBoardThread } from "./useBoardNewThread";
import { NARROW_WINDOW } from "./threadBoard.logic";
import { useBoardStageTracking } from "./useBoardStageTracking";

/** Where the window is, for the Esc ladder; the right panel's levels come from upstream's store. */
type StageLevel = "board" | "stage" | "thread-focus" | "tools" | "tool-focus";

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
 * left, folds to the strip while the thread's tools or the thread itself want the room (and
 * slides over the work from there), or steps aside on a narrow window.
 */
function BoardAndStage(props: { children: ReactNode }) {
  const router = useRouter();
  const { shownTarget: target, modalOpen } = useShownThreadRouteTarget();
  // From the matches, like the target and the modal: the location moves first, and for that one
  // render the stage would have no thread (the board would swap lanes and back, remounting
  // hundreds of cards), or a modal's own path would count as a page on the stage.
  const pathname = useMatches({ select: (matches) => matches.at(-1)?.pathname ?? "/" });
  // Settings and Usage open as a modal over the page or thread behind them, which keeps its place.
  const [stagePathname, setStagePathname] = useState(() => (modalOpen ? "/" : pathname));
  if (!modalOpen && stagePathname !== pathname) setStagePathname(pathname);
  const hasProjects = useProjects().length > 0;
  const narrow = useMediaQuery({ max: NARROW_WINDOW });
  // Upstream shows the right panel as a sheet over the chat up to here, its backdrop over the strip.
  const panelSheet = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const panelThreadKey = useStagePanelThreadKey(target);
  const panel = useRightPanelStore((state) => {
    if (panelThreadKey === null) return "closed";
    const panelState = selectThreadRightPanelState(
      state.byThreadKey,
      parseScopedThreadKey(panelThreadKey),
    );
    if (!panelState.isOpen) return "closed";
    return panelState.maximized ? "maximized" : "open";
  });
  const threadFocus = useBoardLevels((levels) => levels.threadFocus) && target !== null;
  const flyoutOpen = useBoardLevels((levels) => levels.flyoutOpen);
  useBoardStageTracking(target);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the Esc and B shortcuts for as long as the board is on
  useEffect(() => registerBoardLevelShortcuts(router), [router]);

  const staged = target !== null || stagePathname !== "/";
  const folded = target !== null && !narrow && (panel !== "closed" || threadFocus);
  const flyout = target !== null && flyoutOpen && (folded || narrow);
  const targetKey =
    target === null
      ? null
      : target.kind === "server"
        ? scopedThreadKey(target.threadRef)
        : `draft:${target.draftId}`;
  const flyoutScope = `${targetKey}|${folded || narrow}`;
  const flyoutScopeRef = useRef(flyoutScope);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the flyout (module state, for the B and Esc shortcuts) closes once the stage changes or the board unfolds
  useEffect(() => {
    if (flyoutScopeRef.current === flyoutScope) return;
    flyoutScopeRef.current = flyoutScope;
    closeBoardFlyout();
  }, [flyoutScope, flyoutScopeRef]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- thread focus (module state, for the Esc shortcut) ends when you go back to the board or to a page
  useEffect(() => {
    if (targetKey === null && !modalOpen) setThreadFocus(false);
  }, [targetKey, modalOpen]);

  const placement: BoardPlacement | null = !hasProjects
    ? null
    : !staged
      ? "full"
      : flyout
        ? "flyout"
        : narrow || folded
          ? "hidden"
          : "beside";
  const level: StageLevel = !staged
    ? "board"
    : panel === "maximized"
      ? "tool-focus"
      : panel === "open"
        ? "tools"
        : threadFocus
          ? "thread-focus"
          : "stage";
  const withBoard = placement !== null && placement !== "full";
  const strip = withBoard && !narrow && (folded || flyout) && !(panelSheet && panel !== "closed");
  const focusControl =
    target === null || narrow || panel !== "closed" ? null : threadFocus ? "unfocus" : "focus";
  // In tool focus the close button would read as closing the tool; the strip leads to the board.
  const closeControl = level !== "tool-focus" || !strip;
  const stageCardKey = target?.kind === "server" ? scopedThreadKey(target.threadRef) : null;
  return (
    <>
      {placement === "flyout" ? (
        <div
          aria-hidden
          data-board-scrim=""
          onClick={closeBoardFlyout}
          className={cn(
            "fixed inset-y-0 right-0 z-48 bg-background/60 motion-safe:transition-opacity motion-safe:duration-200 motion-safe:starting:opacity-0",
            strip ? "left-13" : "left-0",
          )}
        />
      ) : null}
      {placement === null ? null : (
        <ThreadBoardPage
          placement={placement}
          strip={strip}
          stageCardKey={stageCardKey}
          stageDraftId={target?.kind === "draft" ? target.draftId : null}
          inert={modalOpen}
        />
      )}
      <div
        data-board-stage=""
        data-board-level={level}
        // Views pad their title bar for a collapsed sidebar's toggle; the stage's controls take
        // its place, and the variables below size the gap for them.
        data-sidebar-state={withBoard ? "collapsed" : undefined}
        style={
          withBoard
            ? stageControlsInset(
                placement === "beside" ? "beside" : strip ? "strip" : "window",
                Number(closeControl) + Number(focusControl !== null),
              )
            : undefined
        }
        // Behind the flyout the stage takes no keys or focus.
        inert={placement === "flyout"}
        // Zero wide, not hidden, beside the full board: the layout's fixed overlays (the voice
        // indicator) still show from in here.
        className={cn(
          "relative flex h-dvh min-w-0 flex-1 overflow-hidden",
          placement === "beside" && "border-l",
          // Under the flyout: its fixed title-bar buttons (z-50) would cover the flyout's, and
          // Electron applies drag regions by DOM order, not z-index, so the stage's later
          // title bars would drag the window from the flyout's header. `!`: unlayered CSS.
          placement === "flyout" && "z-0 [&_.drag-region]:[-webkit-app-region:no-drag]!",
        )}
      >
        {props.children}
        {/* After the view: Electron applies drag regions in DOM order, so the view's draggable
            title bar would otherwise swallow clicks on these buttons. */}
        {withBoard ? (
          <StageControls
            level={level}
            narrow={narrow}
            escapeGoesBack={
              !modalOpen && (target !== null ? level === "stage" : ESCAPE_PAGES.has(stagePathname))
            }
            closeControl={closeControl}
            focusControl={focusControl}
          />
        ) : null}
      </div>
    </>
  );
}

/**
 * Where the stage's controls start: past the board's edge beside it, clear of the macOS window
 * controls over the strip or on a narrow window. The view's title bar starts after them.
 */
function stageControlsInset(edge: "beside" | "strip" | "window", controls: number): CSSProperties {
  const left =
    edge === "beside"
      ? "var(--workspace-gutter-start)"
      : edge === "strip"
        ? "max(var(--workspace-gutter-start), calc(var(--workspace-controls-left) - 3.25rem))"
        : "var(--workspace-controls-left)";
  return {
    "--board-stage-controls-left": left,
    "--workspace-titlebar-content-left": `calc(var(--board-stage-controls-left) + ${controls} * (var(--workspace-titlebar-control-size) + var(--workspace-titlebar-control-gap)))`,
  } as CSSProperties;
}

function StageControls(props: {
  level: StageLevel;
  narrow: boolean;
  /** Esc goes back to the board from here (level 2 on a thread or draft). */
  escapeGoesBack: boolean;
  closeControl: boolean;
  focusControl: "focus" | "unfocus" | null;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  // A level change moves or relabels these under a resting pointer; a tooltip popping up there
  // would take the next Esc. They stay quiet until the pointer leaves.
  const [quietLevel, setQuietLevel] = useState<StageLevel | null>(null);
  const [shownLevel, setShownLevel] = useState(props.level);
  if (shownLevel !== props.level) {
    setShownLevel(props.level);
    setQuietLevel(props.level);
  }
  const quiet = quietLevel === props.level;
  const speak = () => setQuietLevel(null);
  const closeLabel = props.narrow
    ? gt("Back to the board")
    : props.escapeGoesBack
      ? gt("Close, back to the board (Esc)", {
          $context: "closes the thread or page beside the board",
        })
      : gt("Close, back to the board", { $context: "closes the page beside the board" });
  const focusLabel =
    props.focusControl === "unfocus"
      ? gt("Show the board beside the thread (Esc)")
      : gt("Give the thread the window");
  return (
    <div className="absolute top-(--workspace-controls-top) left-(--board-stage-controls-left) z-20 flex h-(--workspace-topbar-height) items-center gap-1 [-webkit-app-region:no-drag]">
      {props.closeControl ? (
        <SharedTooltipTrigger
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={closeLabel}
              onClick={() => void navigate({ to: "/" })}
              onPointerLeave={speak}
            />
          }
          label={closeLabel}
          side="bottom"
          disabled={quiet}
        >
          {props.narrow ? <ArrowLeftIcon /> : <XIcon />}
        </SharedTooltipTrigger>
      ) : null}
      {props.focusControl === null ? null : (
        <SharedTooltipTrigger
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={focusLabel}
              onClick={() => setThreadFocus(props.focusControl === "focus")}
              onPointerLeave={speak}
            />
          }
          label={focusLabel}
          side="bottom"
          disabled={quiet}
        >
          {props.focusControl === "unfocus" ? <Minimize2Icon /> : <Maximize2Icon />}
        </SharedTooltipTrigger>
      )}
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

function registerBoardLevelShortcuts(router: AnyRouter): () => void {
  const disposers = [
    registerEscapeStepsBack(router),
    registerEscapeLeavesPage(router),
    registerBoardFlyoutKey(router),
    registerNewThreadKey(router),
    registerFlyoutShortcutGuard(),
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}

function readStageTarget(router: AnyRouter): ThreadRouteTarget | null {
  return resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
}

/**
 * Popups, the palette, the terminal and the browser page keep their keys. The rest of the right
 * panel (diff, files, tabs) does not: maximizing moves focus there.
 */
function keyBelongsElsewhere(event: KeyboardEvent): boolean {
  if (isTerminalFocused() || isBrowserSurfaceFocused()) return true;
  if (isCommandPaletteOpen() || isModelPickerOpen()) return true;
  return event.target instanceof Element && event.target.closest(POPUP_SELECTOR) !== null;
}

// Safari can send a composition-cancelling key with isComposing false but keyCode 229.
const composing = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229;

/**
 * Esc on a thread or draft steps one level back (stepBack) once nothing else wants it: popups,
 * the find bar, a citation highlight and a text selection go first, and a field with text lets
 * go of focus first. Pages: registerEscapeLeavesPage.
 */
function registerEscapeStepsBack(router: AnyRouter): () => void {
  return registerCommands(
    {},
    {
      observe: (event, consumed) => {
        if (event.repeat || composing(event) || event.key !== "Escape") return;
        if (consumed && !preventedOnlyByProseMirror(event)) return;
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const target = readStageTarget(router);
        if (target === null || keyBelongsElsewhere(event)) return;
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
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        stepBack(router, target);
      },
    },
  );
}

/**
 * Esc on Pull requests, Issues and Workflows: a focused field lets go (empty or not), then an
 * open panel closes, then the page goes back to the board. A scope, not an observer: consuming
 * the key keeps upstream's Pull requests Esc (back in history) from also running.
 */
function registerEscapeLeavesPage(router: AnyRouter): () => void {
  return registerCommands(
    {},
    {
      onKeyDown: (event) => {
        if (event.repeat || composing(event) || event.key !== "Escape") return false;
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
        if (!ESCAPE_PAGES.has(router.state.location.pathname)) return false;
        if (keyBelongsElsewhere(event)) return false;
        if (document.querySelector(DISMISSED_FIRST_SELECTOR) !== null) return false;
        event.preventDefault();
        const focused = document.activeElement;
        if (isEditableFocused(event.target)) {
          if (focused instanceof HTMLElement) focused.blur();
          return true;
        }
        const selection = window.getSelection();
        if (selection !== null && !selection.isCollapsed) {
          selection.removeAllRanges();
          return true;
        }
        const panelToggle = document.querySelector<HTMLElement>(
          '[data-board-stage] [data-right-panel-toggle][aria-pressed="true"]',
        );
        if (panelToggle !== null) {
          panelToggle.click();
          return true;
        }
        if (focused instanceof HTMLElement) focused.blur();
        void router.navigate({ to: "/" });
        return true;
      },
    },
  );
}

/** Flyout, tool focus, tools, thread focus, then the board. */
function stepBack(router: AnyRouter, target: ThreadRouteTarget) {
  if (useBoardLevels.getState().flyoutOpen) {
    closeBoardFlyout();
    return;
  }
  const panelRef = readStagePanelThreadRef(target);
  const panels = useRightPanelStore.getState();
  const panel = selectThreadRightPanelState(panels.byThreadKey, panelRef);
  if (panelRef !== null && panel.isOpen) {
    if (panel.maximized) panels.setMaximized(panelRef, false);
    else closeRightPanel(panelRef);
    return;
  }
  if (useBoardLevels.getState().threadFocus) {
    setThreadFocus(false);
    // A narrow window shows no thread focus, so this step would change nothing you can see.
    if (window.innerWidth >= NARROW_WINDOW) return;
  }
  void router.navigate({ to: "/" });
}

/**
 * Closes the panel through upstream's own toggle, which also floats a browser or device view into
 * the mini player when the user wants that; the store's close is the fallback.
 */
function closeRightPanel(panelRef: ScopedThreadRef) {
  const toggle = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-board-stage] [data-right-panel-toggle]"),
  ).find((element) => !element.disabled && element.closest("[data-side-chat-pane]") === null);
  if (toggle) toggle.click();
  else useRightPanelStore.getState().close(panelRef);
}

/**
 * B (by its key, on any layout) toggles the board over the work while it is folded or off a
 * narrow window. Captured, so the chat's type-to-focus does not take the letter; left to fields,
 * any keybinding on the key and the right panel's launcher.
 */
function registerBoardFlyoutKey(router: AnyRouter): () => void {
  return registerCommands(
    {},
    {
      capture: true,
      onKeyDown: (event) => {
        if (event.repeat || composing(event) || surfaceShortcutKey(event) !== "b") return false;
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
        if (isEditableFocused(event.target) || keyBelongsElsewhere(event)) return false;
        if (keybindingClaims(event) || surfaceLauncherClaims("b")) return false;
        const target = readStageTarget(router);
        if (target === null || !boardFolded(target)) return false;
        event.preventDefault();
        setBoardFlyoutOpen(!useBoardLevels.getState().flyoutOpen);
        return true;
      },
    },
  );
}

/**
 * N (by its key, on any layout) and upstream's "chat.new" open a draft at once (startBoardThread).
 * N works from the board, the strip or nowhere (never from inside the stage), is captured so the
 * chat's type-to-focus does not take it, and gives way like B. This "chat.new" scope is newer
 * than upstream's (chatRouteCommands), so it wins.
 */
function registerNewThreadKey(router: AnyRouter): () => void {
  const onModalPage = () => router.state.matches.some((match) => isAppModalPage(match.pathname));
  const disposers = [
    registerCommands(
      {},
      {
        capture: true,
        onKeyDown: (event) => {
          if (event.repeat || composing(event) || surfaceShortcutKey(event) !== "n") return false;
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
          if (!onBoardOrNowhere(event.target)) return false;
          if (isEditableFocused(event.target) || keyBelongsElsewhere(event)) return false;
          if (keybindingClaims(event) || surfaceLauncherClaims("n")) return false;
          if (onModalPage()) return false;
          event.preventDefault();
          startBoardThread(router);
          return true;
        },
      },
    ),
    registerCommands(
      {
        "chat.new": (event) => {
          event.preventDefault();
          event.stopPropagation();
          startBoardThread(router);
        },
      },
      {
        when: () => !onModalPage() && !isCommandPaletteOpen(),
        // Upstream's when-clause context, so a binding shared with the terminal still yields.
        context: () => threadShortcutContext(readStageThreadRef(router)),
      },
    ),
  ];
  return () => {
    for (const dispose of disposers) dispose();
  };
}

function onBoardOrNowhere(target: EventTarget | null): boolean {
  if (!(target instanceof Element) || target === document.body) return true;
  return target.closest("[data-board-surface], [data-board-strip]") !== null;
}

function readStageThreadRef(router: AnyRouter): ScopedThreadRef | null {
  const target = readStageTarget(router);
  return target === null ? null : readStagePanelThreadRef(target);
}

/** The board is folded away: to the strip, or off a narrow window. */
function boardFolded(target: ThreadRouteTarget): boolean {
  if (window.innerWidth < NARROW_WINDOW) return true;
  if (useBoardLevels.getState().threadFocus) return true;
  const panelRef = readStagePanelThreadRef(target);
  return selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, panelRef).isOpen;
}

/**
 * ProseMirror (the composer) prevents the default of every Esc it sees, and the dispatcher then
 * runs no scope at all. An Esc the composer really uses (its menu, a suggestion, dictation) also
 * stops propagating, so a prevented Esc from an editor that still arrives here is unclaimed.
 */
function preventedOnlyByProseMirror(event: KeyboardEvent): boolean {
  return (
    event.defaultPrevented &&
    event.target instanceof Element &&
    event.target.closest(".ProseMirror") !== null
  );
}

function fieldHasText(target: EventTarget | null) {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return target.value !== "";
  }
  return target instanceof Element && (target.textContent ?? "").trim() !== "";
}

// The board flyout is a dialog too, but the board's own Esc and B close it.
const POPUP_SELECTOR =
  '[role="dialog"]:not([data-board-flyout]), [role="alertdialog"], [role="menu"], [role="listbox"]';
const DISMISSED_FIRST_SELECTOR = "[data-thread-find-bar], [data-citation-highlighted]";
const ESCAPE_PAGES: ReadonlySet<string> = new Set(["/pull-requests", "/issues", "/workflows"]);
