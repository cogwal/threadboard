import { useGT, useMessages } from "gt-react";
import { SquareKanbanIcon, PlusIcon } from "lucide-react";
import { useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";

import { isElectron } from "~/env";
import { cn } from "../../lib/utils";
import { ProjectFavicon } from "../ProjectFavicon";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { boardKeyFree } from "./boardKeys";
import { LANE_PRESENTATION, LaneIcon } from "./boardLanePresentation";
import { setBoardFlyoutOpen, useBoardLevels } from "./boardLevels";
import { resolveBoardStatusLabel } from "./ThreadBoardCard";
import {
  resolveStripMarks,
  STRIP_MARK_LIMIT,
  type BoardCard,
  type BoardLane,
} from "./threadBoard.logic";
import type { BoardProjectLabel } from "./useBoardProjectLabels";
import { boardCardKey } from "./useStagePin";

// Needs you is the board icon's badge.
const STRIP_LANES: ReadonlyArray<BoardLane> = ["working", "unread"];
// A mark's slot: its height (min-h-8.5) plus the column's gap (gap-1).
const MARK_SLOT = 38;
// The strip's fixed parts, with room to spare: the title bar band (up to 52px), the board icon
// and two lane counts (3 slots), the dividers, New thread and the bottom padding.
const STRIP_CHROME = 52 + 3 * MARK_SLOT + 24 + MARK_SLOT + 10;

/** A card in the lane the board shows it in (the card on stage keeps the lane it opened in). */
export interface StripCard {
  readonly card: BoardCard;
  readonly lane: BoardLane;
  readonly activityAt: string;
}

/**
 * The board folded to a slim column while the stage needs the room (the thread's tools, or the
 * thread given the window): the lane counts and the threads that want you, one click from the
 * stage. The board icon slides the full board over the work. ThreadBoardPage renders it with
 * its own cards, so both show the same lanes.
 */
export function ThreadBoardStrip(props: {
  cards: ReadonlyArray<StripCard>;
  stageCardKey: string | null;
  projectLabels: ReadonlyMap<string, BoardProjectLabel>;
  inert: boolean;
  onOpen: (thread: BoardCard["thread"]) => void;
  onNewThread: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const flyoutOpen = useBoardLevels((levels) => levels.flyoutOpen);
  const marksThatFit = useMarksThatFit();
  const counts = { needs: 0, working: 0, unread: 0, done: 0 };
  for (const entry of props.cards) counts[entry.lane] += 1;
  const stage =
    props.cards.find((entry) => boardCardKey(entry.card) === props.stageCardKey) ?? null;
  const { marks, hidden } = resolveStripMarks(props.cards, {
    limit: Math.min(STRIP_MARK_LIMIT, marksThatFit),
    stage,
  });
  // The "(B)" hint only while B reaches the board; read when the tooltip is about to show.
  const [boardKeyHint, setBoardKeyHint] = useState(() => boardKeyFree("b"));
  const readBoardKey = () => setBoardKeyHint(boardKeyFree("b"));
  const [newKeyHint, setNewKeyHint] = useState(() => boardKeyFree("n"));
  const readNewKey = () => setNewKeyHint(boardKeyFree("n"));
  const boardLabel = boardKeyHint
    ? gt("Board (B)", { $context: "slides the thread board over the work" })
    : gt("Board", { $context: "slides the thread board over the work" });
  const toggleFlyout = () => setBoardFlyoutOpen(!flyoutOpen);

  return (
    <nav
      aria-label={gt("Folded board")}
      data-board-strip=""
      inert={props.inert}
      // The border starts below the title bar: the macOS window controls reach past the strip.
      className="relative flex h-dvh w-13 shrink-0 flex-col items-center gap-1 overflow-hidden bg-sidebar pb-2.5 after:absolute after:top-(--workspace-topbar-height) after:right-0 after:bottom-0 after:w-px after:bg-border"
    >
      {/* The title bar's band, kept clear and in the stage's colour for the window controls. */}
      <div
        aria-hidden
        className={cn(
          "h-(--workspace-topbar-height) w-full shrink-0 bg-background",
          isElectron && "drag-region",
        )}
      />
      <StripButton
        label={boardLabel}
        pressed={flyoutOpen}
        onClick={toggleFlyout}
        onPointerEnter={readBoardKey}
        onFocus={readBoardKey}
        className="text-foreground"
      >
        <SquareKanbanIcon aria-hidden className="size-4.5" />
        {counts.needs > 0 ? (
          <span className="absolute top-0.5 right-0.5 grid h-3.75 min-w-3.75 place-items-center rounded-full bg-warning px-0.75 text-3xs leading-none font-semibold text-black">
            {counts.needs}
          </span>
        ) : null}
      </StripButton>
      {STRIP_LANES.map((lane) => {
        const label = gt("{lane}: {count}", {
          lane: m(LANE_PRESENTATION[lane].label),
          count: counts[lane],
          $context: "a board lane's name and how many threads it holds",
        });
        return (
          <StripButton key={lane} label={label} onClick={toggleFlyout}>
            <LaneIcon lane={lane} />
            <span className="text-2xs font-semibold tabular-nums">{counts[lane]}</span>
          </StripButton>
        );
      })}
      {marks.length > 0 || hidden > 0 ? (
        <span aria-hidden className="my-1.5 h-px w-6 shrink-0 bg-border" />
      ) : null}
      {/* Only the marks that fit; "+N" opens the board for the rest. New thread stays below. */}
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-hidden">
        {marks.map(({ card, lane }, index) => {
          const key = boardCardKey(card);
          const open = key === props.stageCardKey;
          const project = props.projectLabels.get(
            `${card.thread.environmentId}:${card.thread.projectId}`,
          );
          const label = gt("{title} · {status}", {
            title: card.thread.title,
            // The unpinned card: a finished thread held in Needs you has no failing checks.
            status: m(resolveBoardStatusLabel(card, lane)),
            $context: "a thread's title and its status",
          });
          const groupStarts = index > 0 && marks[index - 1]!.lane === "needs" && lane !== "needs";
          return (
            <div key={key} className="contents">
              {groupStarts ? (
                <span aria-hidden data-strip-divider="" className="h-px w-4 shrink-0 bg-border" />
              ) : null}
              <StripButton
                label={label}
                current={open}
                data-strip-mark={key}
                onClick={() => props.onOpen(card.thread)}
              >
                {project ? (
                  <ProjectFavicon project={project.favicon} className="size-6 rounded-md" />
                ) : (
                  <span className="size-6 rounded-md bg-muted" />
                )}
                <span
                  aria-hidden
                  data-strip-dot={stripDotClassName(card, lane)}
                  className={cn(
                    "absolute right-1 bottom-1 size-2.25 rounded-full border-2 border-sidebar",
                    stripDotClassName(card, lane),
                  )}
                />
                {open ? (
                  <span
                    aria-hidden
                    className="absolute top-2 bottom-2 -left-1.5 w-0.75 rounded-full bg-primary"
                  />
                ) : null}
              </StripButton>
            </div>
          );
        })}
        {hidden > 0 ? (
          <StripButton
            label={gt("{count} more on the board", { count: hidden })}
            onClick={() => setBoardFlyoutOpen(true)}
          >
            <span className="text-2xs font-semibold tabular-nums">+{hidden}</span>
          </StripButton>
        ) : null}
      </div>
      <StripButton
        label={newKeyHint ? gt("New thread (N)") : gt("New thread")}
        onClick={() => props.onNewThread()}
        onPointerEnter={readNewKey}
        onFocus={readNewKey}
      >
        <PlusIcon aria-hidden className="size-4" />
      </StripButton>
    </nav>
  );
}

/** A mark's dot, by the thread's status: red failed, amber approval, violet question, … */
function stripDotClassName(card: BoardCard, lane: BoardLane): string {
  // A finished thread in Needs you is there for its failing checks.
  if (card.lane === "needs" && card.status === "ready") return "bg-destructive";
  switch (card.status) {
    case "failed":
      return "bg-destructive";
    case "approval":
    case "limited":
      return "bg-warning";
    case "input":
      return "bg-indigo-500";
    case "request":
      return "bg-guest";
    case "ready":
      return lane === "done" ? LANE_PRESENTATION.done.dotClassName : "bg-success";
    default:
      return LANE_PRESENTATION.working.dotClassName;
  }
}

/**
 * How many marks fit the window's height: the strip is as tall as the window, and everything
 * but the marks has a fixed height (STRIP_CHROME). Re-renders only when the count changes.
 */
function useMarksThatFit(): number {
  return useSyncExternalStore(subscribeToViewportHeight, () =>
    Math.max(1, Math.floor((window.innerHeight - STRIP_CHROME) / MARK_SLOT)),
  );
}

function subscribeToViewportHeight(onChange: () => void): () => void {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function StripButton(props: {
  label: string;
  onClick: (event: MouseEvent) => void;
  children: ReactNode;
  pressed?: boolean;
  current?: boolean;
  className?: string;
  onPointerEnter?: () => void;
  onFocus?: () => void;
  "data-strip-mark"?: string;
}) {
  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          aria-label={props.label}
          aria-pressed={props.pressed}
          aria-current={props.current ? "page" : undefined}
          data-strip-mark={props["data-strip-mark"]}
          onClick={props.onClick}
          onPointerEnter={props.onPointerEnter}
          onFocus={props.onFocus}
          className={cn(
            "relative flex min-h-8.5 w-9.5 shrink-0 flex-col items-center justify-center gap-px rounded-lg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            (props.pressed || props.current) && "bg-accent",
            props.className,
          )}
        />
      }
      label={props.label}
      side="right"
    >
      {props.children}
    </SharedTooltipTrigger>
  );
}
