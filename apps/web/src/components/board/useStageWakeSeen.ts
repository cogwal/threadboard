import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useEffect, useRef } from "react";

import { useAcknowledgeThreadWoke } from "../../hooks/useThreadActions";
import { getDocumentActivity, subscribeDocumentActivity } from "../../lib/documentActivity";
import type { BoardCard } from "./threadBoard.logic";
import { boardCardKey } from "./useStagePin";

/**
 * Opening a woken thread clears "Woke", however it was opened. Upstream's web visit tracker dates
 * a visit at the thread's last update, which a timer wake comes after, so the board records the
 * wake as seen: once per wake (a later "Mark unread" sticks), and only while you are looking.
 */
export function useStageWakeSeen(
  cards: ReadonlyArray<BoardCard>,
  stageCardKey: string | null,
): void {
  const card =
    stageCardKey === null ? undefined : cards.find((entry) => boardCardKey(entry) === stageCardKey);
  const environmentId = card?.thread.environmentId ?? null;
  const threadId = card?.thread.id ?? null;
  const wokeAt = card?.wokeAt ?? null;
  const visitThread = useAcknowledgeThreadWoke();
  const seenRef = useRef<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records a visit on the server once the woken thread on stage is in front of the user
  useEffect(() => {
    if (environmentId === null || threadId === null || wokeAt === null) return;
    const wake = `${environmentId}:${threadId}:${wokeAt}`;
    const see = () => {
      const activity = getDocumentActivity();
      if (!activity.visible || !activity.focused || seenRef.current === wake) return;
      seenRef.current = wake;
      visitThread(scopeThreadRef(environmentId, threadId), wokeAt);
    };
    see();
    return subscribeDocumentActivity(see);
  }, [environmentId, threadId, wokeAt, visitThread, seenRef]);
}
