import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useEffect } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import type { ThreadRouteTarget } from "../../threadRoutes";
import { markArriving, rememberStage } from "./boardStage";

/**
 * Runs while the board is on. Remembers the thread or draft on the stage (for Resume), and when
 * the draft on the stage is sent, marks the card it becomes so the board rings it once.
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
    const promotedKey = () => {
      const state = useComposerDraftStore.getState();
      const ref =
        state.getDraftSession(draftId)?.promotedTo ?? state.getPromotedDraftRedirect(draftId);
      return ref ? scopedThreadKey(ref) : null;
    };
    // Marks on each send, not on every store change: a send that fails and is retried counts
    // again, while a draft reopened after sending does not.
    let previous = promotedKey();
    return useComposerDraftStore.subscribe(() => {
      const next = promotedKey();
      if (next !== null && next !== previous) markArriving(next);
      previous = next;
    });
  }, [draftId]);
}
