import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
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
import {
  buildSidebarProjectPickerEntries,
  type SidebarProjectSnapshot,
} from "../../sidebarProjectGrouping";
import { readProject, readProjects, readThreadShell } from "../../state/entities";
import { defaultProjectFallbackReadyAtom } from "../../state/projects";
import { resolveThreadRouteTarget } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { closeBoardFlyout } from "./boardLevels";

/**
 * Opens a draft on the stage at once: in a swimlane's project for its + (`group`), else the
 * project of the thread or draft on stage, else the last project used, else the first, never an
 * archived one. The draft's own project picker (upstream's) changes it before sending. Read at
 * call time, for the N key too.
 */
export function startBoardThread(router: AnyRouter, group?: SidebarProjectSnapshot) {
  // A new draft goes on the stage, so the flyout closes even when that draft is already there.
  closeBoardFlyout();
  const preferred = readStageProjectRef(router) ?? readDefaultProjectRef();
  const target = group === undefined ? preferred : resolveSwimlaneProjectRef(group, preferred);
  // No project to start in (every project archived, or none loaded yet): ask for one.
  if (target === null) {
    openCommandPalette({ open: "new-thread-in" });
    return;
  }
  void createNewThreadHandler(router)(target).then((opened) => {
    // The draft already on stage stays put: its composer takes the next keys, not N again.
    if (opened !== null) focusStageComposer();
  });
}

export function useBoardNewThread() {
  const router = useRouter();
  return (group?: SidebarProjectSnapshot) => startBoardThread(router, group);
}

/** Like upstream's folder +: the group's member nearest the preferred project, not archived. */
function resolveSwimlaneProjectRef(
  group: SidebarProjectSnapshot,
  preferred: ScopedProjectRef | null,
): ScopedProjectRef | null {
  const [entry] = buildSidebarProjectPickerEntries({
    groups: [group],
    preferredProjectRef: preferred,
  });
  return entry ? scopeProjectRef(entry.targetProject.environmentId, entry.targetProject.id) : null;
}

function readStageProjectRef(router: AnyRouter): ScopedProjectRef | null {
  const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
  if (target === null) return null;
  let ref: ScopedProjectRef | null = null;
  if (target.kind === "server") {
    const shell = readThreadShell(target.threadRef);
    if (shell !== null) ref = scopeProjectRef(shell.environmentId, shell.projectId);
  } else {
    const draft = useComposerDraftStore.getState().getDraftSession(target.draftId);
    if (draft !== null) ref = scopeProjectRef(draft.environmentId, draft.projectId);
  }
  // A thread can outlive its project's archiving; new work does not go there.
  return ref !== null && readProject(ref)?.archivedAt == null ? ref : null;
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

function focusStageComposer() {
  document
    .querySelector<HTMLElement>('[data-board-stage] [data-testid="composer-editor"]')
    ?.focus();
}
