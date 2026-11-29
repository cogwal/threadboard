import { useState } from "react";

import type { BoardCard, BoardLane } from "./threadBoard.logic";

export interface StagePin {
  readonly key: string;
  readonly lane: BoardLane;
}

/**
 * The card on stage stays in the lane it was in when opened (an Unread card stays in Unread, a
 * run finishing does not move it) and takes its real lane once you leave it.
 */
export function useStagePin(
  cards: ReadonlyArray<BoardCard>,
  stageCardKey: string | null,
): StagePin | null {
  const [stagePin, setStagePin] = useState<StagePin | null>(null);
  if ((stagePin?.key ?? null) !== stageCardKey) {
    const openedLane =
      stageCardKey === null
        ? undefined
        : cards.find((card) => boardCardKey(card) === stageCardKey)?.lane;
    if (stageCardKey !== null && openedLane !== undefined) {
      setStagePin({ key: stageCardKey, lane: openedLane });
    } else if (stagePin !== null) {
      setStagePin(null);
    }
  }
  return stagePin;
}

export const boardCardKey = (card: {
  readonly thread: Pick<BoardCard["thread"], "environmentId" | "id">;
}) => `${card.thread.environmentId}:${card.thread.id}`;
