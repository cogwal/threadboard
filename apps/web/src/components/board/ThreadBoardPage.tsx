import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { pickableProjectGroups } from "@t3tools/client-runtime/state/project-grouping";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { ChevronDownIcon, PlusIcon, SearchIcon, SquarePenIcon, XIcon } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
} from "react";

import { isElectron } from "~/env";
import { openCommandPalette } from "../../commandPaletteBus";
import { useComposerDraftStore } from "../../composerDraftStore";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useScratchProject } from "../../hooks/useScratchProject";
import { useSidebarProjectGroups } from "../../hooks/useSidebarProjectGroups";
import { useStableCallback } from "../../hooks/useStableCallback";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { cn } from "../../lib/utils";
import { selectThreadRightPanelState, useRightPanelStore } from "../../rightPanelStore";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { buildThreadRouteParams } from "../../threadRoutes";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import { Group, GroupSeparator } from "../ui/group";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ThreadBoardCard } from "./ThreadBoardCard";
import { ThreadBoardDraftCard } from "./ThreadBoardDraftCard";
import { boardDraftKey, useBoardDrafts, type BoardDraftEntry } from "./useBoardDrafts";
import { ThreadBoardCardMenu } from "./ThreadBoardCardMenu";
import { ThreadBoardProjectMenu } from "./ThreadBoardProjectMenu";
import { ThreadBoardFilterBar, ThreadBoardProjectFilter } from "./ThreadBoardProjectFilter";
import { ThreadBoardResizeHandle, BOARD_BESIDE_WIDTH_PROPERTY } from "./ThreadBoardResizeHandle";
import { ThreadBoardStrip } from "./ThreadBoardStrip";
import { ThreadBoardUndoNotice } from "./ThreadBoardUndoNotice";
import { ThreadBoardUpdatePill, ThreadBoardUtilities } from "./ThreadBoardUtilities";
import { ResumeStage } from "./ResumeStage";
import { boardKeyFree } from "./boardKeys";
import { closeBoardFlyout, setThreadFocus } from "./boardLevels";
import {
  registerBoardThreadShortcuts,
  type BoardThreadShortcutState,
} from "./boardThreadShortcuts";
import { toggleBoardSwimlane, useBoardView } from "./boardViewStore";
import { clearArriving, peekArriving } from "./boardStage";
import { ThreadBoardMenu, ThreadBoardShelves } from "./ThreadBoardShelves";
import { useBoardThreads } from "./useBoardCards";
import { useBoardProjectLabels } from "./useBoardProjectLabels";
import { useBoardNewThread } from "./useBoardNewThread";
import { ringArrivedCard } from "./useLaneChangeAnimation";
import { boardCardKey as cardKey, useStagePin } from "./useStagePin";
import { useStageWakeSeen } from "./useStageWakeSeen";
import { useSteadySwimlanes } from "./useSteadySwimlanes";
import { LANE_PRESENTATION, LaneIcon } from "./boardLanePresentation";
import {
  BOARD_LANES,
  boardProjectRefKey,
  buildBoardSwimlanes,
  countBoardLanesThatFit,
  resolveAttentionOrder,
  resolveBoardArrowTarget,
  resolveBoardProjectScope,
  resolveBoardWidth,
  resolveFullBoardLanes,
  type BoardArrowKey,
  type BoardCard,
  type BoardLane,
} from "./threadBoard.logic";

/**
 * The whole window, the narrow column beside the stage, out of sight (a narrow window, or folded
 * to the strip), or sliding over the work from the strip.
 */
export type BoardPlacement = "full" | "beside" | "hidden" | "flyout";

/**
 * Every thread, in project swimlanes crossed with state lanes. It is home and the navigation:
 * it fills the window, or narrows beside the stage (ThreadBoardFrame), folding the lanes that do
 * not fit into slim count columns.
 */
export function ThreadBoardPage(props: {
  placement: BoardPlacement;
  /** The card whose thread is on the stage: it keeps its lane until you leave it, and is marked. */
  stageCardKey: string | null;
  /** The draft on the stage, whose card is marked. */
  stageDraftId?: string | null;
  inert: boolean;
  /** Folded to the strip beside the stage (it stays rendered from here, with the same cards). */
  strip?: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const startNewThread = useBoardNewThread();
  // The "(N)" hint only while N reaches the board; read when the tooltip is about to show.
  const [newKeyHint, setNewKeyHint] = useState(() => boardKeyFree("n"));
  const readNewKey = () => setNewKeyHint(boardKeyFree("n"));
  const { cards: boardCards, snoozed, settled } = useBoardThreads();
  const stageDraftId = props.stageDraftId ?? null;
  const boardDrafts = useBoardDrafts(stageDraftId);
  // The draft on stage keeps its project's swimlane, even an empty draft in a project with no
  // threads yet (one just added), so you can see where it lands.
  const stageDraftProjectKey = useComposerDraftStore((store) => {
    const session = stageDraftId === null ? undefined : store.draftThreadsByThreadKey[stageDraftId];
    return session === undefined ? null : boardProjectRefKey(session);
  });
  const groups = useSidebarProjectGroups();
  const { scratchWorkspaceRootFor } = useScratchProject();
  // The "No project" home: nothing to archive, and the palette already offers it.
  const isScratchGroup = (group: SidebarProjectSnapshot) =>
    group.memberProjects.some((member) =>
      isScratchProject(member, scratchWorkspaceRootFor(member.environmentId)),
    );
  const projectLabels = useBoardProjectLabels();
  const [query, setQuery] = useState("");
  const projectFilter = useBoardView((view) => view.projectFilter);
  // Like the sidebar's project picker, an archived project is not a filter choice.
  const projectChoices = pickableProjectGroups(groups);
  const projectScope = resolveBoardProjectScope(projectChoices, projectFilter);
  const collapsed = new Set(useBoardView((view) => view.collapsedProjects));
  const besideWidth = useBoardView((view) => view.besideWidth);
  // While the edge is dragged: how many lanes fit the width under the pointer.
  const [dragLanes, setDragLanes] = useState<number | null>(null);
  const [focusedCardKey, setFocusedCardKey] = useState<string | null>(null);
  const stagePin = useStagePin(boardCards, props.stageCardKey);
  useStageWakeSeen(boardCards, props.stageCardKey);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  // A lane swapped in holds until the board changes level.
  const [picked, setPicked] = useState<{ placement: BoardPlacement; lane: BoardLane } | null>(null);
  if (picked !== null && picked.placement !== props.placement) setPicked(null);
  const pickedLane = picked?.placement === props.placement ? picked.lane : null;
  const pickLane = (lane: BoardLane) => setPicked({ placement: props.placement, lane });
  // Animates the width only right after the placement changes, not while the window resizes.
  const [settledPlacement, setSettledPlacement] = useState(props.placement);
  // Nothing transitions to or from display:none, so no transitionend would settle those; the
  // flyout slides in on its own.
  if (
    settledPlacement !== props.placement &&
    [settledPlacement, props.placement].some((placement) => UNANIMATED.has(placement))
  ) {
    setSettledPlacement(props.placement);
  }
  const compact = props.placement !== "full";
  // The full board's header needs the room; below this it takes the narrow one.
  const narrowWindow = useMediaQuery({ max: "lg" });
  const compactHeader = compact || narrowWindow;
  // A count, so resizing the window re-renders the board only when a lane folds or unfolds.
  const viewportLanes = useSyncExternalStore(subscribeToViewportWidth, () =>
    countBoardLanesThatFit(
      resolveBoardWidth(
        window.innerWidth,
        props.placement === "hidden"
          ? "beside"
          : props.placement === "flyout" && !props.strip
            ? "full"
            : props.placement,
        besideWidth,
      ),
    ),
  );
  const lanesThatFit = props.placement === "beside" ? (dragLanes ?? viewportLanes) : viewportLanes;

  const placedCards = boardCards.map((card) => {
    const pin = stagePin !== null && cardKey(card) === stagePin.key ? stagePin : null;
    return {
      card,
      thread: card.thread,
      activityAt: card.activityAt,
      lane: pin?.lane ?? card.lane,
      wokeAt: (pin === null ? card.wokeAt : pin.wokeAt) ?? null,
    };
  });
  // The thread on stage keeps its card whatever the filter says. The strip is not filtered: it
  // keeps what needs you in sight, with no room to say that something is left out.
  const scopedCards =
    projectScope === null
      ? placedCards
      : placedCards.filter(
          (entry) =>
            projectScope.has(boardProjectRefKey(entry.thread)) ||
            cardKey(entry) === props.stageCardKey,
        );
  const hiddenNeedsYou =
    placedCards.filter((entry) => entry.lane === "needs").length -
    scopedCards.filter((entry) => entry.lane === "needs").length;
  const needle = query.trim().toLowerCase();
  const cards = needle
    ? scopedCards.filter((entry) => entry.thread.title.toLowerCase().includes(needle))
    : scopedCards;
  // Unsent drafts follow the filter (the one on stage stays) and step aside while searching,
  // like the sidebar's draft rows.
  const drafts = needle
    ? []
    : boardDrafts.filter(
        (draft) =>
          projectScope === null ||
          projectScope.has(boardProjectRefKey(draft.thread)) ||
          draft.draftId === stageDraftId,
      );
  const swimlanes = useSteadySwimlanes(
    buildBoardSwimlanes<(typeof groups)[number], BoardEntry>(
      groups,
      [...cards, ...drafts],
      new Set(needle || stageDraftProjectKey === null ? [] : [stageDraftProjectKey]),
    ),
    {
      view: [props.placement, needle, ...(projectScope ?? [])].join("|"),
      visible: props.placement !== "hidden",
      boardRef: sectionRef,
    },
  );
  // Open projects with nothing on the board: a thin row each, below the swimlanes, to start a
  // thread in or archive. Not while searching; the filter narrows them like the swimlanes.
  const swimlaneKeys = new Set(swimlanes.map(({ group }) => group.projectKey));
  const idleProjects = needle
    ? []
    : projectChoices.filter(
        (group) =>
          !isScratchGroup(group) &&
          !swimlaneKeys.has(group.projectKey) &&
          (projectScope === null ||
            group.memberProjectRefs.some((ref) => projectScope.has(boardProjectRefKey(ref)))),
      );
  const idleRows =
    idleProjects.length === 0 ? null : (
      <div className="mt-4 flex flex-col border-t pt-2">
        {idleProjects.map((group) => (
          <section
            key={group.projectKey}
            aria-label={group.displayName}
            data-board-idle-project=""
            className="group/swimlane-head flex h-8 min-w-0 items-center gap-1"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2 px-1.5 text-sm text-muted-foreground">
              {/* Where a swimlane's chevron sits, so the names line up. */}
              <span aria-hidden className="size-4 shrink-0" />
              <ProjectFavicon project={group} className="size-4 opacity-70" />
              <span className="truncate">{group.displayName}</span>
            </span>
            <SwimlaneActions
              group={group}
              menu={!isScratchGroup(group)}
              onNewThread={() => startNewThread(group)}
            />
          </section>
        ))}
      </div>
    );
  // The card marked as on stage: the thread's, or the draft's.
  const stageKey =
    props.stageCardKey ?? (stageDraftId === null ? null : boardDraftKey(stageDraftId));
  const fullLanes = resolveFullBoardLanes({
    fit: lanesThatFit,
    lanesWithCards: new Set([...scopedCards, ...drafts].map((entry) => entry.lane)),
    stageLane: stagePin?.lane ?? null,
    pickedLane,
  });
  const gridTemplateColumns = BOARD_LANES.map((lane) =>
    fullLanes.has(lane) ? "minmax(0, 1fr)" : "2.5rem",
  ).join(" ");
  const fullLanesKey = BOARD_LANES.filter((lane) => fullLanes.has(lane)).join();
  const visible = props.placement !== "hidden";
  // Beside the stage, a swimlane with nothing in its open lanes keeps only its header.
  const rowHasOpenCards = (lanes: Readonly<Record<BoardLane, ReadonlyArray<unknown>>>) =>
    BOARD_LANES.some((lane) => fullLanes.has(lane) && lanes[lane].length > 0);
  const shownRows = swimlanes.filter(
    ({ group, lanes }) => !collapsed.has(group.projectKey) && (!compact || rowHasOpenCards(lanes)),
  );
  const shownCardKeys = shownRows.flatMap(({ lanes }) =>
    BOARD_LANES.filter((lane) => fullLanes.has(lane)).flatMap((lane) => lanes[lane].map(entryKey)),
  );
  const tabStopKey =
    [focusedCardKey, stageKey].find(
      (key): key is string => key !== null && shownCardKeys.includes(key),
    ) ??
    shownCardKeys[0] ??
    null;

  // Once per layout: the placement, the lanes shown, the end of the width transition, the card.
  const scrolledLayoutRef = useRef<string | null>(null);
  const lastStageCardKeyRef = useRef<string | null>(null);
  // Where the full board was scrolled to: hidden (a narrow window) it loses its offset, and
  // beside the stage it has another layout.
  const fullScrollTopRef = useRef(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the board's DOM so the card on stage stays in view when the board's layout changes
  useLayoutEffect(() => {
    // Hidden too (a narrow window), so coming back scrolls to the card you left.
    if (props.stageCardKey !== null) lastStageCardKeyRef.current = props.stageCardKey;
    // Cards move while the board is hidden, so coming back always counts as a new layout.
    if (!visible) scrolledLayoutRef.current = null;
    const layout = [props.placement, props.stageCardKey, fullLanesKey, settledPlacement].join("|");
    if (!visible || scrolledLayoutRef.current === layout) return;
    scrolledLayoutRef.current = layout;
    const scroller = scrollRef.current;
    if (props.stageCardKey !== null) {
      findCardElement(scroller, props.stageCardKey)?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    } else if (props.placement === "full" && scroller !== null) {
      // Back on the full board, where it was, then only as far as the card just left.
      scroller.scrollTop = fullScrollTopRef.current;
      const left = lastStageCardKeyRef.current;
      const leftCard = left === null ? null : findCardElement(scroller, left);
      leftCard?.scrollIntoView({ block: "nearest" });
      // Esc or the close button took focus with the stage; the card you left gets it back.
      if (document.activeElement === null || document.activeElement === document.body) {
        leftCard?.focus({ preventScroll: true });
      }
    }
  }, [
    visible,
    props.placement,
    props.stageCardKey,
    fullLanesKey,
    settledPlacement,
    scrollRef,
    lastStageCardKeyRef,
    fullScrollTopRef,
  ]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- rings the card a just-sent thread became, once the board can show it; DOM animation only
  useLayoutEffect(() => {
    const arriving = peekArriving();
    if (!visible || arriving === null) return;
    if (!boardCards.some((card) => cardKey(card) === arriving)) return;
    const card = findCardElement(scrollRef.current, arriving)?.closest("article");
    if (!card) return;
    clearArriving();
    ringArrivedCard(card);
  }, [visible, boardCards, scrollRef]);

  // Set when a card opens from the flyout: the stage changes, so focus goes with it, not back.
  const pickedFromFlyoutRef = useRef(false);
  // Where focus was when the flyout opened; undefined while it is closed.
  const flyoutOpenerRef = useRef<HTMLElement | null | undefined>(undefined);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves keyboard focus into the board as it slides over the work, and back to where it came from when it closes
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (props.placement === "flyout") {
      if (flyoutOpenerRef.current !== undefined) return;
      flyoutOpenerRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      pickedFromFlyoutRef.current = false;
      const card =
        section?.querySelector<HTMLElement>('[data-board-card][aria-current="page"]') ??
        section?.querySelector<HTMLElement>('[data-board-card][tabindex="0"]');
      (card ?? section)?.focus({ preventScroll: card === null });
      return;
    }
    // Not in a cleanup: React restores the focus a commit started with after its cleanups run.
    const opener = flyoutOpenerRef.current;
    if (opener === undefined) return;
    flyoutOpenerRef.current = undefined;
    if (pickedFromFlyoutRef.current) return;
    const active = document.activeElement;
    if (active !== null && active !== document.body && !section?.contains(active)) return;
    const back =
      opener !== null &&
      opener !== document.body &&
      opener.isConnected &&
      !section?.contains(opener)
        ? opener
        : document.querySelector<HTMLElement>('[data-board-stage] [data-testid="composer-editor"]');
    back?.focus({ preventScroll: true });
  }, [props.placement, sectionRef, pickedFromFlyoutRef, flyoutOpenerRef]);

  const openThread = (thread: Pick<BoardCard["thread"], "environmentId" | "id">) => {
    pickedFromFlyoutRef.current = true;
    closeBoardFlyout();
    // Switching from the folded board keeps it folded: a thread without its tools open gets the
    // window (thread focus) instead of the board unfolding beside it.
    const ref = scopeThreadRef(thread.environmentId, thread.id);
    if (
      props.strip &&
      !selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref).isOpen
    ) {
      setThreadFocus(true);
    }
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(ref),
    });
  };
  // One identity for every card, so memoized cards skip board renders that do not change them.
  const openCard = useStableCallback(openThread);
  const openDraft = (draft: BoardDraftEntry) => {
    pickedFromFlyoutRef.current = true;
    closeBoardFlyout();
    const ref = scopeThreadRef(draft.thread.environmentId, draft.threadId);
    if (
      props.strip &&
      !selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref).isOpen
    ) {
      setThreadFocus(true);
    }
    void navigate({ to: "/draft/$draftId", params: { draftId: draft.draftId } });
  };
  // Next, previous and jump-to-thread walk the board you see in attention order: the project
  // filter, the search and collapsed swimlanes leave threads out. Registered once; the ref hands
  // them the latest order and opener.
  const attention = resolveAttentionOrder(
    swimlanes
      .filter(({ group }) => !collapsed.has(group.projectKey))
      .flatMap(({ lanes }) => BOARD_LANES.flatMap((lane) => lanes[lane]))
      .filter(isThreadEntry),
  );
  const threadShortcutsRef = useRef<BoardThreadShortcutState | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the shortcut scope (registered once, below) the board's latest order and opener
  useLayoutEffect(() => {
    const threads = new Map(attention.map((entry) => [cardKey(entry), entry.thread]));
    threadShortcutsRef.current = {
      order: [...threads.keys()],
      current: props.stageCardKey,
      open: (key) => {
        const thread = threads.get(key);
        if (thread) openThread(thread);
      },
    };
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the thread shortcuts with the app's key dispatcher while the board is on
  useEffect(
    () =>
      registerBoardThreadShortcuts(
        () => threadShortcutsRef.current ?? { order: [], current: null, open: () => {} },
      ),
    [threadShortcutsRef],
  );
  // Over the work the board is modal: Tab cycles inside it.
  const trapTab = (event: KeyboardEvent<HTMLElement>) => {
    if (props.placement !== "flyout" || event.key !== "Tab") return;
    const stops = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'button, input, a[href], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
    const first = stops[0];
    const last = stops.at(-1);
    if (first === undefined || last === undefined) return;
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  };
  const onBoardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current =
      event.target instanceof HTMLElement ? event.target.dataset.boardCard : undefined;
    if (current === undefined || !ARROW_KEYS.has(event.key)) return;
    const grid = shownRows.map(({ lanes }) =>
      BOARD_LANES.filter((lane) => fullLanes.has(lane)).map((lane) => lanes[lane].map(entryKey)),
    );
    const target = resolveBoardArrowTarget(grid, current, event.key as BoardArrowKey);
    if (target === null) return;
    event.preventDefault();
    event.currentTarget.querySelector<HTMLElement>(`[data-board-card="${target}"]`)?.focus();
  };
  const showLaneLabel = (lane: BoardLane, count: number) =>
    gt("Show {lane} ({count})", { lane: m(LANE_PRESENTATION[lane].label), count });

  const search = (
    <InputGroup className={compactHeader ? "max-w-56 min-w-24 flex-1" : "w-60 min-w-28 shrink"}>
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={gt("Search threads on the board")}
        placeholder={compactHeader ? gt("Search") : gt("Search threads")}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
    </InputGroup>
  );

  const flyout = props.placement === "flyout";
  return (
    <>
      {props.strip ? (
        <ThreadBoardStrip
          cards={placedCards}
          stageCardKey={props.stageCardKey}
          projectLabels={projectLabels}
          inert={props.inert}
          onOpen={openThread}
          onNewThread={() => startNewThread()}
        />
      ) : null}
      <section
        ref={sectionRef}
        {...workspaceAreaProps("board", 0, gt("Board", { $context: "the thread board" }))}
        // Over the work it is modal: the stage behind it is inert (ThreadBoardFrame).
        role={flyout ? "dialog" : "region"}
        // N starts a thread from here (ThreadBoardFrame), not from inside the stage.
        data-board-surface=""
        aria-modal={flyout ? true : undefined}
        data-board-flyout={flyout ? "" : undefined}
        style={
          flyout
            ? FLYOUT_HEADER_INSET
            : props.placement === "beside" && besideWidth !== undefined
              ? ({ [BOARD_BESIDE_WIDTH_PROPERTY]: `${besideWidth}px` } as CSSProperties)
              : undefined
        }
        inert={props.inert}
        onKeyDown={trapTab}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget) setSettledPlacement(props.placement);
        }}
        className={cn(
          "flex h-dvh min-h-0 shrink-0 flex-col overflow-hidden bg-background surface-grain outline-none",
          props.placement === "full" && "w-full",
          // Keep in step with BOARD_STAGE_WIDTH and resolveBesideMaxWidth (threadBoard.logic.ts);
          // a dragged width (ThreadBoardResizeHandle) replaces the share of the window.
          props.placement === "beside" &&
            "relative w-[clamp(420px,var(--board-beside-width,clamp(420px,40vw,680px)),max(420px,calc(100vw-480px)))]",
          props.placement === "hidden" && "hidden",
          // Over the work, right of the strip (keep in step with BOARD_FLYOUT_WIDTH); without the
          // strip (a narrow window, or the panel as a sheet) it takes the whole width.
          flyout &&
            "fixed inset-y-0 z-49 border-r shadow-lg motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-(--ease-drawer) motion-safe:starting:-translate-x-6",
          flyout && (props.strip ? "left-13 w-[min(720px,70vw)]" : "left-0 w-full"),
          settledPlacement !== props.placement &&
            "motion-safe:transition-[width] motion-safe:duration-(--panel-animation-duration) motion-safe:ease-out",
        )}
      >
        <header
          className={cn(
            "flex h-[var(--workspace-topbar-height)] shrink-0 items-center border-b pr-(--workspace-gutter-end) pl-(--workspace-controls-left)",
            compactHeader ? "gap-2" : "gap-3",
            isElectron && "drag-region",
            // Beside the stage, the window's own controls sit over the stage's title bar instead.
            isElectron && !compact && "wco:pr-(--workspace-native-controls-inset)",
            // Over the work, right of the strip; without it the flyout has the window's controls.
            flyout && props.strip && "pl-(--board-flyout-header-left)",
            isElectron && flyout && !props.strip && "wco:pr-(--workspace-native-controls-inset)",
          )}
        >
          {compactHeader ? (
            <>
              <Group>
                <SharedTooltipTrigger
                  render={
                    <Button
                      size="sm"
                      onClick={() => startNewThread()}
                      onPointerEnter={readNewKey}
                      onFocus={readNewKey}
                      aria-label={gt("New thread")}
                    />
                  }
                  label={newKeyHint ? gt("New thread (N)") : gt("New thread")}
                  side="bottom"
                >
                  <SquarePenIcon aria-hidden />
                  <T context="start a new thread">New</T>
                </SharedTooltipTrigger>
                <GroupSeparator />
                <NewThreadInButton />
              </Group>
              {compact ? null : <ResumeStage />}
              {search}
              <ThreadBoardProjectFilter groups={projectChoices} compact />
              <span className="flex-1" />
              <ThreadBoardUndoNotice />
              <ThreadBoardUpdatePill />
              <ThreadBoardMenu
                snoozed={snoozed}
                settled={settled}
                projectScope={projectScope}
                projectLabels={projectLabels}
                onOpen={openThread}
              />
              {props.placement === "flyout" ? (
                <SharedTooltipTrigger
                  render={
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={gt("Close the board (Esc)")}
                      onClick={closeBoardFlyout}
                    />
                  }
                  label={gt("Close the board (Esc)")}
                  side="bottom"
                >
                  <XIcon aria-hidden />
                </SharedTooltipTrigger>
              ) : null}
            </>
          ) : (
            <>
              <Group>
                <Button size="sm" onClick={() => startNewThread()}>
                  <SquarePenIcon aria-hidden />
                  <T>New thread</T>
                </Button>
                <GroupSeparator />
                <NewThreadInButton />
              </Group>
              <ResumeStage />
              <span className="flex-1" />
              <ThreadBoardUndoNotice />
              <ThreadBoardProjectFilter groups={projectChoices} compact={false} />
              <ThreadBoardShelves
                snoozed={snoozed}
                settled={settled}
                projectScope={projectScope}
                projectLabels={projectLabels}
                onOpen={openThread}
              />
              {search}
              <span aria-hidden className="h-5 w-px shrink-0 bg-border" />
              <ThreadBoardUtilities />
            </>
          )}
        </header>
        <ThreadBoardFilterBar
          groups={projectChoices}
          hiddenNeedsYou={hiddenNeedsYou}
          compact={compactHeader}
        />

        <div
          ref={scrollRef}
          data-board-scroll=""
          onKeyDown={onBoardKeyDown}
          onScroll={(event) => {
            if (props.placement === "full")
              fullScrollTopRef.current = event.currentTarget.scrollTop;
          }}
          className="flex min-h-0 flex-1 flex-col overflow-auto px-4 pb-4 scrollbar-gutter-both"
        >
          {swimlanes.length === 0 && projectChoices.length === 0 ? (
            // No project to put a thread in (none yet, or all archived): upstream's way to add one.
            <div className="mx-auto mt-16 flex max-w-sm flex-col items-center gap-3 text-center">
              <p className="text-sm text-muted-foreground">
                {gt("Add a project to start your first thread.")}
              </p>
              <Button size="sm" onClick={() => openCommandPalette({ open: "add-project" })}>
                <PlusIcon aria-hidden />
                <T>Add project</T>
              </Button>
            </div>
          ) : swimlanes.length === 0 ? (
            <>
              <p className="mx-auto mt-16 max-w-sm text-center text-sm text-muted-foreground">
                {needle ? (
                  <T>No threads match.</T>
                ) : projectScope !== null ? (
                  <T>Nothing on the board in the selected projects.</T>
                ) : (
                  <T>
                    Nothing on the board. Threads that are running, waiting on you, or done show up
                    here.
                  </T>
                )}
              </p>
              {idleRows}
            </>
          ) : (
            <>
              {/* The last swimlane grows, so its lanes reach the bottom instead of stopping mid-page. */}
              <div className="flex grow flex-col">
                <div
                  // Above the cards' request boxes (z-10), which would otherwise scroll over it.
                  className="sticky top-0 z-20 grid gap-2.5 bg-background surface-grain pt-3 pb-1.5"
                  style={{ gridTemplateColumns }}
                >
                  {BOARD_LANES.map((lane) => {
                    const count = cards.filter((card) => card.lane === lane).length;
                    return fullLanes.has(lane) ? (
                      <div
                        key={lane}
                        className="flex min-w-0 items-center gap-2 px-1 text-sm font-semibold"
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            LANE_PRESENTATION[lane].dotClassName,
                          )}
                        />
                        <span className="truncate">{m(LANE_PRESENTATION[lane].label)}</span>
                        <span className="font-medium text-muted-foreground">{count}</span>
                      </div>
                    ) : (
                      <SharedTooltipTrigger
                        key={lane}
                        render={
                          <button
                            type="button"
                            aria-label={showLaneLabel(lane, count)}
                            onClick={() => pickLane(lane)}
                            className="flex h-7 items-center justify-center rounded-lg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                          />
                        }
                        label={showLaneLabel(lane, count)}
                        side="bottom"
                      >
                        <LaneIcon lane={lane} />
                      </SharedTooltipTrigger>
                    );
                  })}
                </div>
                {swimlanes.map(({ group, lanes }) => {
                  const isCollapsed = collapsed.has(group.projectKey);
                  return (
                    <section
                      key={group.projectKey}
                      className="mt-2.5 flex flex-col last:grow"
                      aria-label={group.displayName}
                    >
                      <div className="group/swimlane-head flex min-w-0 items-center gap-1">
                        <button
                          type="button"
                          aria-expanded={!isCollapsed}
                          onClick={() => toggleBoardSwimlane(group.projectKey)}
                          className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 text-left text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        >
                          <ChevronDownIcon
                            aria-hidden
                            className={cn(
                              "size-4 shrink-0 text-muted-foreground transition-transform",
                              isCollapsed && "-rotate-90",
                            )}
                          />
                          <ProjectFavicon project={group} className="size-4" />
                          <span className="truncate">{group.displayName}</span>
                          {group.archived ? (
                            <span className="shrink-0 rounded-sm border px-1 text-2xs font-normal text-muted-foreground">
                              {gt("Archived", { $context: "project state" })}
                            </span>
                          ) : null}
                          <span className="ml-1 flex items-center gap-2.5 text-xs font-normal text-muted-foreground">
                            {BOARD_LANES.map((lane) =>
                              lanes[lane].filter(isThreadEntry).length === 0 ? null : (
                                <span key={lane} className="flex items-center gap-1.5">
                                  <span
                                    aria-hidden
                                    className={cn(
                                      "size-2 rounded-full",
                                      LANE_PRESENTATION[lane].dotClassName,
                                    )}
                                  />
                                  {lanes[lane].filter(isThreadEntry).length}
                                </span>
                              ),
                            )}
                          </span>
                        </button>
                        <SwimlaneActions
                          group={group}
                          menu={!isScratchGroup(group)}
                          onNewThread={() => startNewThread(group)}
                        />
                      </div>
                      {isCollapsed || (compact && !rowHasOpenCards(lanes)) ? null : (
                        <div className="mt-1 grid grow gap-2.5" style={{ gridTemplateColumns }}>
                          {BOARD_LANES.map((lane) => {
                            const laneCards = lanes[lane];
                            if (!fullLanes.has(lane)) {
                              // The card on stage can sit in a folded lane (Needs you holds the only
                              // open place): its cell carries the card's selected bar.
                              const holdsStageCard = laneCards.some(
                                (entry) => entryKey(entry) === stageKey,
                              );
                              return (
                                <button
                                  key={lane}
                                  type="button"
                                  // The lane heads above carry the swap for the keyboard.
                                  tabIndex={-1}
                                  aria-label={showLaneLabel(lane, laneCards.length)}
                                  data-holds-stage-card={holdsStageCard ? "" : undefined}
                                  onClick={() => pickLane(lane)}
                                  className={cn(
                                    "relative flex min-h-13 flex-col items-center gap-1.5 self-start rounded-xl border border-dashed py-2 text-xs font-semibold text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                                    holdsStageCard &&
                                      "border-solid border-primary/50 before:absolute before:inset-y-2 before:-left-px before:w-[3px] before:rounded-full before:bg-primary",
                                  )}
                                >
                                  {laneCards.length === 0 ? (
                                    <span aria-hidden className="opacity-50">
                                      ·
                                    </span>
                                  ) : (
                                    <>
                                      <span>{laneCards.length}</span>
                                      {laneCards.slice(0, SLIM_LANE_DOTS).map((entry) => (
                                        <span
                                          key={entryKey(entry)}
                                          aria-hidden
                                          className={cn(
                                            "size-1.5 rounded-full",
                                            LANE_PRESENTATION[lane].dotClassName,
                                          )}
                                        />
                                      ))}
                                    </>
                                  )}
                                </button>
                              );
                            }
                            // Empty lanes stay short, so a calm board does not read as broken; beside
                            // the stage they shrink to a thin cell, the room goes to cards.
                            // Beside the stage and over the work an empty cell is nothing at all;
                            // the room goes to cards.
                            if (laneCards.length === 0 && compact) {
                              return <div key={lane} aria-hidden />;
                            }
                            return laneCards.length === 0 ? (
                              <div
                                key={lane}
                                className="flex h-13 items-center justify-center self-start rounded-xl border border-dashed px-3 text-center text-xs text-muted-foreground"
                              >
                                {m(LANE_PRESENTATION[lane].empty)}
                              </div>
                            ) : (
                              <div
                                key={lane}
                                data-board-lane={lane}
                                className="flex min-h-13 min-w-0 flex-col gap-1.5 rounded-xl border bg-muted/60 p-1.5"
                              >
                                {laneCards.map((entry) =>
                                  isThreadEntry(entry) ? (
                                    <ThreadBoardCard
                                      key={entry.thread.id}
                                      card={entry.card}
                                      cardKey={cardKey(entry)}
                                      lane={entry.lane}
                                      onStage={cardKey(entry) === props.stageCardKey}
                                      tabStop={cardKey(entry) === tabStopKey}
                                      onOpen={openCard}
                                      onFocus={setFocusedCardKey}
                                    />
                                  ) : (
                                    <ThreadBoardDraftCard
                                      key={entryKey(entry)}
                                      draft={entry}
                                      cardKey={entryKey(entry)}
                                      onStage={entryKey(entry) === stageKey}
                                      tabStop={entryKey(entry) === tabStopKey}
                                      onOpen={() => openDraft(entry)}
                                      onFocus={() => setFocusedCardKey(entryKey(entry))}
                                    />
                                  ),
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
              {idleRows}
            </>
          )}
        </div>
        {props.placement === "beside" ? (
          <ThreadBoardResizeHandle
            onDragWidth={(width) =>
              setDragLanes(width === null ? null : countBoardLanesThatFit(width))
            }
          />
        ) : null}
      </section>
      <ThreadBoardCardMenu />
    </>
  );
}

// Only the part of the macOS window controls past the strip is in the flyout's way.
const FLYOUT_HEADER_INSET = {
  "--board-flyout-header-left":
    "max(var(--workspace-gutter-start), calc(var(--workspace-controls-left) - 3.25rem))",
} as CSSProperties;

const SLIM_LANE_DOTS = 4;

const UNANIMATED: ReadonlySet<BoardPlacement> = new Set(["hidden", "flyout"]);

const ARROW_KEYS: ReadonlySet<string> = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

type BoardThreadEntry = {
  readonly card: BoardCard;
  readonly thread: BoardCard["thread"];
  readonly activityAt: string;
  readonly lane: BoardLane;
  readonly wokeAt: string | null;
};
type BoardEntry = BoardThreadEntry | BoardDraftEntry;

const isThreadEntry = (entry: BoardEntry): entry is BoardThreadEntry => !("kind" in entry);

const entryKey = (entry: BoardEntry) =>
  isThreadEntry(entry) ? cardKey(entry) : boardDraftKey(entry.draftId);

function findCardElement(scroller: HTMLElement | null, key: string) {
  return scroller?.querySelector<HTMLElement>(`[data-board-card="${CSS.escape(key)}"]`) ?? null;
}

function subscribeToViewportWidth(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/** Beside New thread: pick the project, or add or create one, in the palette's "New thread in…". */
function NewThreadInButton() {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <Button
          size="icon-sm"
          aria-label={gt("New thread in...")}
          onClick={() => openCommandPalette({ open: "new-thread-in" })}
        />
      }
      label={gt("New thread in a project, or a new one")}
      side="bottom"
    >
      <ChevronDownIcon aria-hidden />
    </SharedTooltipTrigger>
  );
}

/** A swimlane header's + and project menu: always shown, muted until the header is hovered. */
function SwimlaneActions(props: {
  group: SidebarProjectSnapshot;
  menu: boolean;
  onNewThread: () => void;
}) {
  const gt = useGT();
  const label = gt("New thread in {project}", { project: props.group.displayName });
  return (
    <span className="flex shrink-0 items-center opacity-50 transition-opacity group-focus-within/swimlane-head:opacity-100 group-hover/swimlane-head:opacity-100 has-[[data-popup-open]]:opacity-100 [@media(hover:none)]:opacity-100">
      <SharedTooltipTrigger
        render={
          <Button size="icon-xs" variant="ghost" aria-label={label} onClick={props.onNewThread} />
        }
        label={label}
        side="bottom"
      >
        <PlusIcon aria-hidden />
      </SharedTooltipTrigger>
      {props.menu ? <ThreadBoardProjectMenu group={props.group} /> : null}
    </span>
  );
}
