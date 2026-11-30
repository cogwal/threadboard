import { useState } from "react";

import type { BoardCard, BoardLane } from "./threadBoard.logic";

export interface StagePin {
  readonly key: string;
  readonly lane: BoardLane;
  /** A woken card opened from the top of its lane stays there while on stage. */
  readonly wokeAt: string | null;
}

/**
 * The card on stage stays where it was when opened (an Unread card stays in Unread, a run
 * finishing does not move it, a woken card stays on top) and takes its real place once you leave.
 */
export function useStagePin(
  cards: ReadonlyArray<BoardCard>,
  stageCardKey: string | null,
): StagePin | null {
  const [stagePin, setStagePin] = useState<StagePin | null>(null);
  if ((stagePin?.key ?? null) !== stageCardKey) {
    const opened =
      stageCardKey === null ? undefined : cards.find((card) => boardCardKey(card) === stageCardKey);
    if (stageCardKey !== null && opened !== undefined) {
      setStagePin({ key: stageCardKey, lane: opened.lane, wokeAt: opened.wokeAt ?? null });
    } else if (stagePin !== null) {
      setStagePin(null);
    }
  }
  return stagePin;
}

export const boardCardKey = (card: {
  readonly thread: Pick<BoardCard["thread"], "environmentId" | "id">;
}) => `${card.thread.environmentId}:${card.thread.id}`;
