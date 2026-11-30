import { useState } from "react";

import { resolveStagePin, type BoardCard, type StagePin } from "./threadBoard.logic";

/** The lane the card on stage is shown in (resolveStagePin), kept while it stays on stage. */
export function useStagePin(
  cards: ReadonlyArray<BoardCard>,
  stageCardKey: string | null,
): StagePin | null {
  const [stagePin, setStagePin] = useState<StagePin | null>(null);
  const card =
    stageCardKey === null ? undefined : cards.find((entry) => boardCardKey(entry) === stageCardKey);
  const next = resolveStagePin(stagePin, stageCardKey, card);
  if (next !== stagePin) setStagePin(next);
  return next;
}

export const boardCardKey = (card: {
  readonly thread: Pick<BoardCard["thread"], "environmentId" | "id">;
}) => `${card.thread.environmentId}:${card.thread.id}`;
