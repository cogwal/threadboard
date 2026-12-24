import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { composerFileLinksToPlainText } from "@t3tools/shared/composerInlineTokens";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useShallow } from "zustand/react/shallow";

import {
  type ComposerThreadDraftState,
  type DraftId,
  useComposerDraftStore,
} from "../../composerDraftStore";
import { useDraftTerminalLabels, useSidebarDrafts } from "../sidebar/SidebarDraftBlock";

/** An unsent draft's card: dashed, at the bottom of its project's Needs-you lane. */
export interface BoardDraftEntry {
  readonly kind: "draft";
  readonly draftId: DraftId;
  readonly threadId: ThreadId;
  readonly thread: { readonly environmentId: EnvironmentId; readonly projectId: ProjectId };
  readonly lane: "needs";
  readonly activityAt: string;
  /** The draft's first words; null when it holds only attachments or a terminal. */
  readonly title: string | null;
}

export const boardDraftKey = (draftId: string) => `draft:${draftId}`;

/**
 * The unsent drafts upstream keeps for the sidebar's draft rows (with text, attachments or a
 * terminal), newest first. A draft moved into a project that has one leaves both listed. The
 * open draft's title stays as it was when opened, so typing in it does not re-render the board.
 */
export function useBoardDrafts(stageDraftId: string | null): ReadonlyArray<BoardDraftEntry> {
  const terminalLabels = useDraftTerminalLabels();
  const { draftIds, routeDraftComposer } = useSidebarDrafts(null, stageDraftId, terminalLabels);
  const titles = useComposerDraftStore(
    useShallow((store) =>
      draftIds.map((draftId) =>
        draftTitle(
          draftId === stageDraftId
            ? routeDraftComposer
            : (store.draftsByThreadKey[draftId] ?? null),
        ),
      ),
    ),
  );
  const sessions = useComposerDraftStore(
    useShallow((store) => draftIds.map((draftId) => store.draftThreadsByThreadKey[draftId])),
  );
  return draftIds.flatMap((draftId, index) => {
    const session = sessions[index];
    if (session === undefined) return [];
    return [
      {
        kind: "draft" as const,
        draftId,
        threadId: session.threadId,
        thread: { environmentId: session.environmentId, projectId: session.projectId },
        lane: "needs" as const,
        activityAt: session.createdAt,
        title: titles[index] ?? null,
      },
    ];
  });
}

function draftTitle(composer: ComposerThreadDraftState | null): string | null {
  if (composer === null) return null;
  const firstLine =
    composerFileLinksToPlainText(
      replaceComposerContextReferences(composer.prompt, (occurrence) => occurrence.label),
    )
      .trim()
      .split("\n", 1)[0] ?? "";
  return firstLine === "" ? null : firstLine;
}
