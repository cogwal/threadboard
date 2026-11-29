import { useEffect } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import type { ThreadRouteTarget } from "../../threadRoutes";
import { markArriving, rememberStage } from "./boardStage";

/**
 * Runs while the board is on. Remembers the thread or draft on the stage (for Resume), and once
 * the draft on the stage is sent, marks the card it becomes so the board beside it rings it once.
 */
export function useBoardStageTracking(target: ThreadRouteTarget | null) {
  const draftId = target?.kind === "draft" ? target.draftId : null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records the stage in module state the board reads for its Resume button
  useEffect(() => {
    if (target !== null) rememberStage(target);
  }, [target]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the draft store to catch the moment the draft becomes a thread
  useEffect(() => {
    if (draftId === null) return;
    const promotedRef = () => {
      const state = useComposerDraftStore.getState();
      return state.getDraftSession(draftId)?.promotedTo ?? state.getPromotedDraftRedirect(draftId);
    };
    // A draft that was already sent (reopened from history) has no card to announce.
    if (promotedRef() !== null) return;
    // Marks once: a later mark would ring the card again the next time it changes lane.
    const unsubscribe = useComposerDraftStore.subscribe(() => {
      const threadRef = promotedRef();
      if (threadRef === null) return;
      markArriving(threadRef);
      unsubscribe();
    });
    return unsubscribe;
  }, [draftId]);
}
