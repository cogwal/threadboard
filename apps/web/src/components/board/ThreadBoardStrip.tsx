import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { SquareKanbanIcon, PlusIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

import { isElectron } from "~/env";
import { cn } from "../../lib/utils";
import { buildThreadRouteParams } from "../../threadRoutes";
import { ProjectFavicon } from "../ProjectFavicon";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { LANE_PRESENTATION, LaneIcon } from "./boardLanePresentation";
import { setBoardFlyoutOpen, useBoardLevels } from "./boardLevels";
import { resolveBoardStatusLabel } from "./ThreadBoardCard";
import { resolveStripMarks, type BoardLane } from "./threadBoard.logic";
import { useBoardThreads } from "./useBoardCards";
import { useBoardNewThread } from "./useBoardNewThread";
import { useBoardProjectLabels } from "./useBoardProjectLabels";
import { boardCardKey, useStagePin } from "./useStagePin";

const STRIP_LANES: ReadonlyArray<BoardLane> = ["needs", "working", "unread"];

/**
 * The board folded to a slim column while the stage needs the room (the thread's tools, or the
 * thread given the window): the lane counts and the threads that want you, one click from the
 * stage. The board icon slides the full board over the work.
 */
export function ThreadBoardStrip(props: { stageCardKey: string | null; inert: boolean }) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const startNewThread = useBoardNewThread();
  const { cards } = useBoardThreads();
  const projectLabels = useBoardProjectLabels();
  const flyoutOpen = useBoardLevels((levels) => levels.flyoutOpen);
  // Like the board, the thread on stage keeps the lane it was opened in.
  const stagePin = useStagePin(cards, props.stageCardKey);
  const placed = cards.map((card) =>
    stagePin !== null && boardCardKey(card) === stagePin.key
      ? { ...card, lane: stagePin.lane }
      : card,
  );
  const counts = { needs: 0, working: 0, unread: 0, done: 0 };
  for (const card of placed) counts[card.lane] += 1;
  const marks = resolveStripMarks(placed);
  const boardLabel = gt("Board (B)", { $context: "slides the thread board over the work" });
  const toggleFlyout = () => setBoardFlyoutOpen(!flyoutOpen);

  return (
    <nav
      aria-label={gt("Folded board")}
      data-board-strip=""
      inert={props.inert}
      className="flex h-dvh w-13 shrink-0 flex-col items-center gap-1 overflow-hidden border-r bg-sidebar pb-2.5"
    >
      {/* The window's own controls sit over the top of the strip on macOS. */}
      <div
        aria-hidden
        className={cn("h-(--workspace-topbar-height) w-full shrink-0", isElectron && "drag-region")}
      />
      <StripButton
        label={boardLabel}
        pressed={flyoutOpen}
        onClick={toggleFlyout}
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
      {marks.length > 0 ? (
        <span aria-hidden className="my-1.5 h-px w-6 shrink-0 bg-border" />
      ) : null}
      {/* Marks that do not fit a short window clip; New thread stays at the bottom. */}
      <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-hidden">
        {marks.map((card) => {
          const key = boardCardKey(card);
          const open = key === props.stageCardKey;
          const project = projectLabels.get(
            `${card.thread.environmentId}:${card.thread.projectId}`,
          );
          const label = gt("{title} · {status}", {
            title: card.thread.title,
            status:
              card.lane === "unread"
                ? m(LANE_PRESENTATION.unread.label)
                : m(resolveBoardStatusLabel(card)),
            $context: "a thread's title and its status",
          });
          return (
            <StripButton
              key={key}
              label={label}
              current={open}
              data-strip-mark={key}
              onClick={() =>
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: buildThreadRouteParams(
                    scopeThreadRef(card.thread.environmentId, card.thread.id),
                  ),
                })
              }
            >
              {project ? (
                <ProjectFavicon project={project.favicon} className="size-6 rounded-md" />
              ) : (
                <span className="size-6 rounded-md bg-muted" />
              )}
              <span
                aria-hidden
                className={cn(
                  "absolute right-1 bottom-1 size-2.25 rounded-full border-2 border-sidebar",
                  LANE_PRESENTATION[card.lane].dotClassName,
                )}
              />
              {open ? (
                <span
                  aria-hidden
                  className="absolute top-2 bottom-2 -left-1.5 w-0.75 rounded-full bg-primary"
                />
              ) : null}
            </StripButton>
          );
        })}
      </div>
      <StripButton
        label={gt("New thread (Shift-click to pick a project)")}
        onClick={(event) => startNewThread(event)}
      >
        <PlusIcon aria-hidden className="size-4" />
      </StripButton>
    </nav>
  );
}

function StripButton(props: {
  label: string;
  onClick: (event: MouseEvent) => void;
  children: ReactNode;
  pressed?: boolean;
  current?: boolean;
  className?: string;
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
          className={cn(
            "relative flex min-h-8.5 w-9.5 shrink-0 flex-col items-center justify-center gap-px rounded-lg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            props.pressed && "bg-accent",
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
