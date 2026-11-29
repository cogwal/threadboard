import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ArrowUpRightIcon } from "lucide-react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { useQuietThreadShell } from "../../state/entities";
import { buildDraftThreadRouteParams, buildThreadRouteParams } from "../../threadRoutes";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useLastStage } from "./boardStage";
import { useBoardProjectLabels } from "./useBoardProjectLabels";

/**
 * Picks up the thread or draft that last had the stage, so board and thread are one click apart.
 * It reads as going forward into work: the board is home, the thread is where you go from it.
 */
export function ResumeStage() {
  const gt = useGT();
  const navigate = useNavigate();
  const stage = useLastStage();
  const thread = useQuietThreadShell(stage?.kind === "server" ? stage.threadRef : null);
  const draft = useComposerDraftStore((store) => {
    const session = stage?.kind === "draft" ? store.getDraftSession(stage.draftId) : null;
    return session && session.promotedTo == null
      ? `${session.environmentId}:${session.projectId}`
      : null;
  });
  const projectLabels = useBoardProjectLabels();
  if (stage === null) return null;
  // A draft has no title yet, and "New thread" would read like the button beside it.
  const label =
    stage.kind === "draft"
      ? draft === null
        ? null
        : projectLabels.has(draft)
          ? gt("Resume draft in {project}", { project: projectLabels.get(draft)!.displayName })
          : gt("Resume draft")
      : thread !== null && thread.archivedAt === null
        ? gt("Resume {title}", { title: thread.title })
        : null;
  if (label === null) return null;
  const text = stage.kind === "draft" ? label : (thread?.title ?? label);
  const open = () => {
    if (stage.kind === "server") {
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(stage.threadRef),
      });
    } else {
      void navigate({ to: "/draft/$draftId", params: buildDraftThreadRouteParams(stage.draftId) });
    }
  };
  return (
    <SharedTooltipTrigger
      render={
        <Button
          size="sm"
          variant="outline"
          className="max-w-64 min-w-0 shrink"
          aria-label={label}
          onClick={open}
        />
      }
      label={label}
      side="bottom"
    >
      <span className="truncate">{text}</span>
      <ArrowUpRightIcon aria-hidden className="text-muted-foreground" />
    </SharedTooltipTrigger>
  );
}
