import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import type { ScopedProjectRef } from "@t3tools/contracts";
import { useRouter, type AnyRouter } from "@tanstack/react-router";

import { openCommandPalette } from "../../commandPaletteBus";
import { useComposerDraftStore } from "../../composerDraftStore";
import {
  createNewThreadHandler,
  readLastUsedProjectKey,
  resolveDefaultProjectRef,
} from "../../hooks/useHandleNewThread";
import { getClientSettings } from "../../hooks/useSettings";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { readProjects, readThreadShell } from "../../state/entities";
import { defaultProjectFallbackReadyAtom } from "../../state/projects";
import { resolveThreadRouteTarget } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { closeBoardFlyout } from "./boardLevels";

/**
 * Opens a draft on the stage at once, in `projectRef` (a swimlane's +), else the project of the
 * thread or draft on stage, else the last project used, else the first. The draft's own project
 * picker (upstream's) changes it before sending. Read at call time, for the N key too.
 */
export function startBoardThread(router: AnyRouter, projectRef?: ScopedProjectRef) {
  // A new draft goes on the stage, so the flyout closes even when that draft is already there.
  closeBoardFlyout();
  const target = projectRef ?? readStageProjectRef(router) ?? readDefaultProjectRef();
  // No project to start in (every project archived, or none loaded yet): ask for one.
  if (target === null) {
    openCommandPalette({ open: "new-thread-in" });
    return;
  }
  void createNewThreadHandler(router)(target);
}

export function useBoardNewThread() {
  const router = useRouter();
  return (projectRef?: ScopedProjectRef) => startBoardThread(router, projectRef);
}

function readStageProjectRef(router: AnyRouter): ScopedProjectRef | null {
  const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
  if (target === null) return null;
  if (target.kind === "server") {
    const shell = readThreadShell(target.threadRef);
    return shell === null ? null : scopeProjectRef(shell.environmentId, shell.projectId);
  }
  const draft = useComposerDraftStore.getState().getDraftSession(target.draftId);
  return draft === null ? null : scopeProjectRef(draft.environmentId, draft.projectId);
}

// The same default upstream's new-thread shortcut and palette entry use.
function readDefaultProjectRef(): ScopedProjectRef | null {
  const lastUsedProjectKey = readLastUsedProjectKey();
  return resolveDefaultProjectRef(
    readProjects(),
    useUiStateStore.getState().projectOrder,
    lastUsedProjectKey,
    appAtomRegistry.get(defaultProjectFallbackReadyAtom(lastUsedProjectKey)),
    selectProjectGroupingSettings(getClientSettings()),
  );
}
