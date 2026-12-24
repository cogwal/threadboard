import {
  effectiveSnoozed,
  isIndefiniteSnooze,
  threadWokeAt,
} from "@t3tools/client-runtime/state/thread-settled";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import {
  hasUnseenCompletion,
  resolveThreadListStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { resolveThreadCurrentPullRequestLink } from "@t3tools/client-runtime/thread-pull-requests";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";

import type { SidebarThreadSummary } from "../../types";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";

export type BoardLane = "needs" | "working" | "unread" | "done";
export const BOARD_LANES: ReadonlyArray<BoardLane> = ["needs", "working", "unread", "done"];

export interface BoardLaneInput {
  readonly status: ThreadListStatus;
  readonly pullRequestChecksFailing: boolean;
  /** The latest run finished after the user last opened the thread. */
  readonly unread: boolean;
}

/** Lanes come from state only (see fork/thread-board/VISION.md). */
export function resolveBoardLane(input: BoardLaneInput): BoardLane {
  switch (input.status) {
    case "approval":
    case "input":
    // The agent resumes once the user does something outside the thread, such as signing in.
    case "action":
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
  readonly status: ThreadListStatus;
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
  // Not the sidebar's row status, which reads a failure as done once you have seen it: opening
  // is not handling, so a failure waits until it is retried, settled or snoozed.
  const status = resolveThreadListStatus(thread);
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

export interface StagePin {
  readonly key: string;
  readonly lane: BoardLane;
  /** A woken card opened from the top of its lane stays there while on stage. */
  readonly wokeAt: string | null;
}

/** The moves the card on stage does not make while it is there, by the lane it is shown in. */
const STAGE_HELD_MOVES: Partial<Record<BoardLane, ReadonlyArray<BoardLane>>> = {
  needs: ["unread", "done"],
  unread: ["done"],
};

/**
 * Where the card on stage is shown, given where it was shown last (`pin`) and what its thread
 * says now (`card`). A card in Needs you or Unread with nothing left to do, such as one you just
 * read, stays under your eyes and takes its real place once you leave. Every other move happens
 * at once: into Needs you above all, and into Working when the agent starts or resumes.
 */
export function resolveStagePin(
  pin: StagePin | null,
  stageCardKey: string | null,
  card: Pick<BoardCard, "lane" | "wokeAt"> | undefined,
): StagePin | null {
  if (stageCardKey === null) return null;
  const same = pin?.key === stageCardKey ? pin : null;
  if (card === undefined) return same;
  if (same !== null) {
    if (card.lane === same.lane) return same;
    if (STAGE_HELD_MOVES[same.lane]?.includes(card.lane)) return same;
  }
  return { key: stageCardKey, lane: card.lane, wokeAt: card.wokeAt ?? null };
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

// The server's own ids, such as `provider-session:provider-instance:codex`, mean nothing on a
// card. Plain words before a colon (`run:`, `thread:`) count only in front of a UUID, so a script
// name such as `run:build` stays. A sentence's closing punctuation is not part of an id.
const INTERNAL_ID =
  /\b(?:(?:provider-session|provider-instance|provider-thread|provider-turn|runtime-request|turn-item):|(?:thread|run|session|message|command|effect):(?=\S*[0-9a-f]{8}-[0-9a-f]{4}-))[\w%:./-]*[\w%/-]/g;
const EMPTY_WRAPPERS = /\(\s*\)|\[\s*\]|""|''|``/g;

/**
 * A failure as a card can show it: its first line without internal ids. Null without an error;
 * the line as it was when nothing readable is left of it.
 */
export function summarizeBoardError(error: string | null): string | null {
  const line = error
    ?.split("\n")
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate !== "");
  if (line === undefined) return null;
  const readable = line
    .replace(INTERNAL_ID, "")
    .replace(EMPTY_WRAPPERS, "")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
  return /\p{L}/u.test(readable) ? readable : line;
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
  /** An unsent draft: last in Needs you, below every request. */
  readonly kind?: "draft";
  readonly thread: Pick<SidebarThreadSummary, "environmentId" | "projectId">;
}

export interface BoardSwimlane<G, C> {
  readonly group: G;
  readonly lanes: Readonly<Record<BoardLane, ReadonlyArray<C>>>;
}

/**
 * One swimlane per project group that has cards or a project in `keep`. Projects with a request
 * in Needs you first (a draft there is not one), then sidebar order. Woken cards top their lane;
 * Needs you queues oldest first, drafts last; the other lanes show the newest first.
 */
export function buildBoardSwimlanes<G extends BoardProjectGroup, C extends BoardSwimlaneCard>(
  groups: ReadonlyArray<G>,
  cards: ReadonlyArray<C>,
  keep: ReadonlySet<string> = new Set(),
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
    const lanes =
      lanesByGroup.get(group.projectKey) ??
      (group.memberProjectRefs.some((ref) => keep.has(boardProjectRefKey(ref)))
        ? { needs: [], working: [], unread: [], done: [] }
        : undefined);
    if (lanes === undefined) continue;
    sortLanes(lanes);
    swimlanes.push({ group, lanes });
  }
  return [
    ...swimlanes.filter((swimlane) => hasRequest(swimlane.lanes.needs)),
    ...swimlanes.filter((swimlane) => !hasRequest(swimlane.lanes.needs)),
  ];
}

const hasRequest = (cards: ReadonlyArray<BoardSwimlaneCard>) =>
  cards.some((card) => card.kind !== "draft");

/** Wakes closer than this are told by the clock, even across midnight. */
const WAKE_CLOCK_MS = 12 * 60 * 60 * 1_000;

/**
 * How to say when a snoozed thread wakes: the clock for today (or the next hours), the weekday
 * within a week, else the date. "never" for a snooze that waits for you.
 */
export function resolveWakeStyle(
  snoozedUntil: string,
  now: Date,
): "never" | "time" | "weekday" | "date" {
  if (isIndefiniteSnooze(snoozedUntil)) return "never";
  const wake = new Date(snoozedUntil);
  // Calendar days apart on this device's clock; rounded, since a DST day is not 24 hours.
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((day(wake).getTime() - day(now).getTime()) / (24 * 60 * 60 * 1_000));
  if (days <= 0 || wake.getTime() - now.getTime() < WAKE_CLOCK_MS) return "time";
  return days < 7 ? "weekday" : "date";
}

/**
 * The swimlane order (project keys) to show: `sorted`, or with a `held` order every project in
 * its held place and new ones last. Held places of rows that are gone are kept, so an undo puts
 * a row back where it was.
 */
export function holdSwimlaneOrder(
  held: ReadonlyArray<string> | null,
  sorted: ReadonlyArray<string>,
): ReadonlyArray<string> {
  if (held === null) return sorted;
  const added = sorted.filter((key) => !held.includes(key));
  return added.length === 0 ? held : [...held, ...added];
}

type SortedCard = Pick<BoardSwimlaneCard, "activityAt" | "wokeAt" | "kind">;

function sortLanes(lanes: Record<BoardLane, SortedCard[]>) {
  // Requests queue oldest first; drafts follow them, the newest first.
  lanes.needs.sort(
    (a, b) =>
      Number(a.kind === "draft") - Number(b.kind === "draft") ||
      compareWake(a, b) ||
      (a.kind === "draft" ? compareActivity(b, a) : compareActivity(a, b)),
  );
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
/** Dragging the board wider stops here, so the stage keeps room for the chat. */
const STAGE_MIN_WIDTH = 480;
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
 * The board's width: the whole window, its share beside the stage (or the width dragged there,
 * kept clear of the stage's minimum), or the flyout over the work (the whole window on a narrow
 * one).
 */
export function resolveBoardWidth(
  viewportWidth: number,
  placement: "full" | "beside" | "flyout",
  besideWidth?: number,
): number {
  if (placement === "full") return viewportWidth;
  if (placement === "flyout") {
    if (viewportWidth < NARROW_WINDOW) return viewportWidth;
    return Math.min(BOARD_FLYOUT_WIDTH.max, viewportWidth * BOARD_FLYOUT_WIDTH.share);
  }
  const { min, share, max } = BOARD_STAGE_WIDTH;
  if (besideWidth === undefined) return Math.min(max, Math.max(min, viewportWidth * share));
  return Math.min(resolveBesideMaxWidth(viewportWidth), Math.max(min, besideWidth));
}

/** How wide the board beside the stage can be dragged. */
export function resolveBesideMaxWidth(viewportWidth: number): number {
  return Math.max(BOARD_STAGE_WIDTH.min, viewportWidth - STAGE_MIN_WIDTH);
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
