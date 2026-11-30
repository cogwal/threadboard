import { effectiveSnoozed, threadWokeAt } from "@t3tools/client-runtime/state/thread-settled";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import { resolveThreadCurrentPullRequestLink } from "@t3tools/client-runtime/thread-pull-requests";
import type { ScopedProjectRef } from "@t3tools/contracts";

import type { SidebarThreadSummary } from "../../types";
import {
  hasUnseenCompletion,
  resolveSidebarRowStatus,
  resolveThreadLastVisitedAt,
  type SidebarThreadStatus,
} from "../Sidebar.logic";

export type BoardLane = "needs" | "working" | "unread" | "done";
export const BOARD_LANES: ReadonlyArray<BoardLane> = ["needs", "working", "unread", "done"];

export interface BoardLaneInput {
  readonly status: SidebarThreadStatus;
  readonly pullRequestChecksFailing: boolean;
  /** The latest run finished after the user last opened the thread. */
  readonly unread: boolean;
}

/** Lanes come from state only (see fork/thread-board/VISION.md). */
export function resolveBoardLane(input: BoardLaneInput): BoardLane {
  switch (input.status) {
    case "approval":
    case "input":
    case "request":
    case "limited":
    case "failed":
      return "needs";
    // The agent was running when its environment's connection dropped; its real state is unknown.
    case "connecting":
    case "reconnecting":
    case "offline":
    case "preparing":
    case "working":
    // Waiting on a subagent, or on background work the agent started (a monitor, a running
    // command); either way the agent resumes on its own, so the thread is not done.
    case "waiting":
      return "working";
    case "ready":
      if (input.pullRequestChecksFailing) return "needs";
      return input.unread ? "unread" : "done";
  }
}

export interface BoardCard {
  readonly thread: SidebarThreadSummary;
  readonly status: SidebarThreadStatus;
  readonly lane: BoardLane;
  readonly activityAt: string;
  /** When it came back from a snooze, until the thread is opened. */
  readonly wokeAt?: string | null;
}

/**
 * The thread's card, or null when it is off the board: settled or snoozed. The local visit mark
 * only counts for servers that do not track visits, like the sidebar.
 */
export function resolveBoardCard(
  thread: SidebarThreadSummary,
  now: string,
  localLastVisitedAt?: string,
): BoardCard | null {
  if (thread.settledOverride === "settled" || effectiveSnoozed(thread, { now })) return null;
  const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, localLastVisitedAt);
  const status = resolveSidebarRowStatus({ ...thread, lastVisitedAt });
  const pullRequest = resolveThreadCurrentPullRequestLink(thread.pullRequests)?.snapshot ?? null;
  const wokeAt = threadWokeAt(thread, { now });
  return {
    thread,
    status,
    // Like the sidebar's "Woke": any visit since the wake clears it.
    wokeAt:
      wokeAt !== null &&
      (lastVisitedAt === undefined || Date.parse(lastVisitedAt) < Date.parse(wokeAt))
        ? wokeAt
        : null,
    lane: resolveBoardLane({
      status,
      pullRequestChecksFailing:
        pullRequest?.state === "open" && pullRequest.checksState === "failing",
      // The server sets the first visit mark when a thread's first turn is sent, so threads an
      // agent or a schedule started still read as unread; only imported history has none.
      unread: hasUnseenCompletion({ ...thread, lastVisitedAt }),
    }),
    activityAt: resolveThreadActivityTimestamp(thread) ?? thread.updatedAt,
  };
}

/**
 * Whether a follow-up waits behind the running turn. The shell then presents the queued run as
 * the latest one while the earlier run stays live; a queue held after a stop is not presented.
 * (`hasQueuedTurnStart` is the snooze gate: true while setting up, and only briefly after a send.)
 */
export function hasQueuedFollowUp(
  thread: Pick<SidebarThreadSummary, "latestRun" | "runtime">,
): boolean {
  if (thread.latestRun?.status !== "queued") return false;
  const status = thread.runtime?.status;
  return (
    status === "preparing" || status === "starting" || status === "running" || status === "waiting"
  );
}

export interface BoardProjectGroup {
  readonly projectKey: string;
  readonly memberProjectRefs: ReadonlyArray<ScopedProjectRef>;
}

export interface BoardSwimlaneCard {
  readonly lane: BoardLane;
  readonly activityAt: string;
  /** A woken card sits on top of its lane. */
  readonly wokeAt?: string | null;
  readonly thread: Pick<SidebarThreadSummary, "environmentId" | "projectId">;
}

export interface BoardSwimlane<G, C> {
  readonly group: G;
  readonly lanes: Readonly<Record<BoardLane, ReadonlyArray<C>>>;
}

/**
 * One swimlane per project group that has cards. Projects with a card in Needs you come first,
 * the rest keep the given (sidebar) order. Woken cards top their lane, the latest wake first.
 * Below them Needs you is a queue, oldest first; the other lanes show the newest first.
 */
export function buildBoardSwimlanes<G extends BoardProjectGroup, C extends BoardSwimlaneCard>(
  groups: ReadonlyArray<G>,
  cards: ReadonlyArray<C>,
): ReadonlyArray<BoardSwimlane<G, C>> {
  const groupKeyByProject = new Map<string, string>();
  for (const group of groups) {
    for (const ref of group.memberProjectRefs) {
      groupKeyByProject.set(`${ref.environmentId}:${ref.projectId}`, group.projectKey);
    }
  }
  const lanesByGroup = new Map<string, Record<BoardLane, C[]>>();
  for (const card of cards) {
    const groupKey = groupKeyByProject.get(`${card.thread.environmentId}:${card.thread.projectId}`);
    if (groupKey === undefined) continue;
    let lanes = lanesByGroup.get(groupKey);
    if (lanes === undefined) {
      lanes = { needs: [], working: [], unread: [], done: [] };
      lanesByGroup.set(groupKey, lanes);
    }
    lanes[card.lane].push(card);
  }
  const swimlanes: BoardSwimlane<G, C>[] = [];
  for (const group of groups) {
    const lanes = lanesByGroup.get(group.projectKey);
    if (lanes === undefined) continue;
    sortLanes(lanes);
    swimlanes.push({ group, lanes });
  }
  return [
    ...swimlanes.filter((swimlane) => swimlane.lanes.needs.length > 0),
    ...swimlanes.filter((swimlane) => swimlane.lanes.needs.length === 0),
  ];
}

type SortedCard = Pick<BoardSwimlaneCard, "activityAt" | "wokeAt">;

function sortLanes(lanes: Record<BoardLane, SortedCard[]>) {
  lanes.needs.sort((a, b) => compareWake(a, b) || compareActivity(a, b));
  lanes.working.sort((a, b) => compareWake(a, b) || compareActivity(b, a));
  lanes.unread.sort((a, b) => compareWake(a, b) || compareActivity(b, a));
  lanes.done.sort((a, b) => compareWake(a, b) || compareActivity(b, a));
}

function compareWake(a: SortedCard, b: SortedCard): number {
  return wakeTime(b) - wakeTime(a);
}

function wakeTime(card: SortedCard): number {
  return card.wokeAt ? Date.parse(card.wokeAt) : 0;
}

function compareActivity(
  a: Pick<BoardSwimlaneCard, "activityAt">,
  b: Pick<BoardSwimlaneCard, "activityAt">,
): number {
  return Date.parse(a.activityAt) - Date.parse(b.activityAt);
}

export const boardProjectRefKey = (ref: {
  readonly environmentId: string;
  readonly projectId: string;
}) => `${ref.environmentId}:${ref.projectId}`;

/**
 * The projects (`boardProjectRefKey`) the project filter narrows the board to, or null when it
 * shows everything: nothing selected, or none of the selected projects is listed (removed, or its
 * environment is not connected yet), so a stale choice never leaves the board blank.
 */
export function resolveBoardProjectScope(
  groups: ReadonlyArray<BoardProjectGroup>,
  selected: ReadonlyArray<string>,
): ReadonlySet<string> | null {
  const chosen = groups.filter((group) => selected.includes(group.projectKey));
  if (chosen.length === 0) return null;
  return new Set(chosen.flatMap((group) => group.memberProjectRefs.map(boardProjectRefKey)));
}

// Keep BOARD_STAGE_WIDTH and BOARD_FLYOUT_WIDTH in step with the board's width classes in
// ThreadBoardPage.
export const BOARD_STAGE_WIDTH = { min: 420, share: 0.4, max: 680 } as const;
const BOARD_FLYOUT_WIDTH = { share: 0.7, max: 720 } as const;
/** Below this width the window shows the board or the stage, not both, and no strip. */
export const NARROW_WINDOW = 900;
const LANE_MIN_WIDTH = 200;
const SLIM_LANE_WIDTH = 40;
const LANE_GAP = 10;
// The scroller's side padding.
const BOARD_INSET = 32;
/** After Needs you (while it has cards) and the card on stage, lanes stay open in this order. */
const LANE_FOLD_ORDER: ReadonlyArray<BoardLane> = ["unread", "working", "done", "needs"];

/**
 * The board's width: the whole window, its share beside the stage, or the flyout over the work
 * (the whole window on a narrow one).
 */
export function resolveBoardWidth(
  viewportWidth: number,
  placement: "full" | "beside" | "flyout",
): number {
  if (placement === "full") return viewportWidth;
  if (placement === "flyout") {
    if (viewportWidth < NARROW_WINDOW) return viewportWidth;
    return Math.min(BOARD_FLYOUT_WIDTH.max, viewportWidth * BOARD_FLYOUT_WIDTH.share);
  }
  const { min, share, max } = BOARD_STAGE_WIDTH;
  return Math.min(max, Math.max(min, viewportWidth * share));
}

/** How many lanes fit side by side; the others fold into slim count columns. At least one. */
export function countBoardLanesThatFit(width: number): number {
  let count = BOARD_LANES.length;
  const slots = BOARD_LANES.length;
  while (
    count > 1 &&
    count * LANE_MIN_WIDTH +
      (slots - count) * SLIM_LANE_WIDTH +
      (slots - 1) * LANE_GAP +
      BOARD_INSET >
      width
  ) {
    count -= 1;
  }
  return count;
}

/**
 * The lanes shown at full width, exactly as many as fit. Needs you comes first while it has
 * cards, then the lane holding the card on stage, then Unread, Working and Done, those with
 * cards before the empty ones. A lane the user swapped in takes the last open place, so a swap
 * always shows, even when one lane fits.
 */
export function resolveFullBoardLanes(input: {
  readonly fit: number;
  readonly lanesWithCards: ReadonlySet<BoardLane>;
  readonly stageLane: BoardLane | null;
  readonly pickedLane: BoardLane | null;
}): ReadonlySet<BoardLane> {
  const order: BoardLane[] = [];
  const add = (lane: BoardLane | null) => {
    if (lane !== null && !order.includes(lane)) order.push(lane);
  };
  if (input.lanesWithCards.has("needs")) add("needs");
  add(input.stageLane);
  for (const lane of LANE_FOLD_ORDER) if (input.lanesWithCards.has(lane)) add(lane);
  for (const lane of LANE_FOLD_ORDER) add(lane);
  const open = order.slice(0, Math.max(1, input.fit));
  if (input.pickedLane !== null && !open.includes(input.pickedLane)) {
    open[open.length - 1] = input.pickedLane;
  }
  return new Set(open);
}

export type BoardArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

/**
 * The card an arrow key moves to. The grid is swimlanes × lanes of card keys. Up and down walk
 * one lane across swimlanes; left and right move to the nearest card of the next lane that has
 * one in the same swimlane. Null when there is nowhere to go.
 */
export function resolveBoardArrowTarget(
  grid: ReadonlyArray<ReadonlyArray<ReadonlyArray<string>>>,
  current: string,
  key: BoardArrowKey,
): string | null {
  for (const [row, lanes] of grid.entries()) {
    for (const [lane, cards] of lanes.entries()) {
      const index = cards.indexOf(current);
      if (index === -1) continue;
      if (key === "ArrowDown") {
        if (index + 1 < cards.length) return cards[index + 1]!;
        for (const next of grid.slice(row + 1)) if (next[lane]?.length) return next[lane][0]!;
        return null;
      }
      if (key === "ArrowUp") {
        if (index > 0) return cards[index - 1]!;
        for (const previous of grid.slice(0, row).toReversed()) {
          const column = previous[lane];
          if (column?.length) return column[column.length - 1]!;
        }
        return null;
      }
      const step = key === "ArrowRight" ? 1 : -1;
      for (let column = lane + step; column >= 0 && column < lanes.length; column += step) {
        const target = lanes[column]!;
        if (target.length > 0) return target[Math.min(index, target.length - 1)]!;
      }
      return null;
    }
  }
  return null;
}

/**
 * The visit that marks a card as seen, for "Mark read": the run's completion, or the wake when
 * that came later, so one action also clears "Woke". Null when there is neither.
 */
export function resolveBoardSeenAt(card: Pick<BoardCard, "thread" | "wokeAt">): string | null {
  const completedAt = card.thread.latestRun?.completedAt ?? null;
  const wokeAt = card.wokeAt ?? null;
  if (wokeAt === null) return completedAt;
  return completedAt === null || Date.parse(wokeAt) > Date.parse(completedAt)
    ? wokeAt
    : completedAt;
}

/** Most project marks the strip shows; a "+N" button opens the board for the rest. */
export const STRIP_MARK_LIMIT = 7;

/**
 * The threads the folded board keeps in reach, at most `limit` marks: Needs you (oldest wait
 * first), then Unread (newest first), and always the thread on stage, whatever its lane. When
 * they do not all fit, the last place goes to a "+N" button, so `hidden` counts the rest.
 */
export function resolveStripMarks<C extends Pick<BoardSwimlaneCard, "lane" | "activityAt">>(
  cards: ReadonlyArray<C>,
  options: { readonly limit: number; readonly stage: C | null },
): { readonly marks: ReadonlyArray<C>; readonly hidden: number } {
  const attention = resolveAttentionOrder(cards).filter(
    (card) => card.lane === "needs" || card.lane === "unread",
  );
  const { stage } = options;
  const pool = stage !== null && !attention.includes(stage) ? [...attention, stage] : attention;
  const limit = Math.max(0, options.limit);
  if (pool.length <= limit) return { marks: pool, hidden: 0 };
  const room = Math.max(0, limit - 1);
  let marks = pool.slice(0, room);
  if (stage !== null && room > 0 && !marks.includes(stage)) {
    marks = [...pool.slice(0, room - 1), stage];
  }
  return { marks, hidden: pool.length - marks.length };
}

/**
 * The order the next/previous/jump-to-thread shortcuts walk with the board on: Needs you (oldest
 * wait first), then Unread, Working and Done (newest first), each across projects.
 */
export function resolveAttentionOrder<C extends Pick<BoardSwimlaneCard, "lane" | "activityAt">>(
  cards: ReadonlyArray<C>,
): ReadonlyArray<C> {
  const lanes: Record<BoardLane, C[]> = { needs: [], working: [], unread: [], done: [] };
  for (const card of cards) lanes[card.lane].push(card);
  sortLanes(lanes);
  return [...lanes.needs, ...lanes.unread, ...lanes.working, ...lanes.done];
}

/**
 * Where next or previous goes from `current`: one step along `order`, stopping at either end.
 * From something off the list (a draft, a page, the board) next starts at the top and previous
 * at the bottom.
 */
export function resolveAdjacentInOrder(
  order: ReadonlyArray<string>,
  current: string | null,
  direction: "previous" | "next",
): string | null {
  const index = current === null ? -1 : order.indexOf(current);
  if (index === -1) return (direction === "next" ? order[0] : order.at(-1)) ?? null;
  return order[index + (direction === "next" ? 1 : -1)] ?? null;
}
