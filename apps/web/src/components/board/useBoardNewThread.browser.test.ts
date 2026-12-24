// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type ScopedProjectRef } from "@t3tools/contracts/environment";
import type { AnyRouter } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vite-plus/test";

import { DraftId, useComposerDraftStore } from "../../composerDraftStore";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useBoardLevels } from "./boardLevels";

const host = vi.hoisted(() => ({
  defaultRef: null as ScopedProjectRef | null,
  archived: new Set<string>(),
  shellProjects: new Map<string, string>(),
  handler: vi.fn(),
  palette: vi.fn(),
}));

vi.mock(import("../../hooks/useHandleNewThread"), async (original) => ({
  ...(await original()),
  createNewThreadHandler: (() => host.handler) as never,
  readLastUsedProjectKey: () => null,
  resolveDefaultProjectRef: () => host.defaultRef,
}));
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  readProjects: () => [],
  readProject: ((ref: ScopedProjectRef) => ({
    archivedAt: host.archived.has(ref.projectId) ? "2026-11-29T10:00:00.000Z" : null,
  })) as never,
  readThreadShell: ((ref: { threadId: string }) => {
    const projectId = host.shellProjects.get(ref.threadId);
    return projectId === undefined
      ? null
      : { environmentId: ENV, projectId: ProjectId.make(projectId) };
  }) as never,
}));
vi.mock(import("../../commandPaletteBus"), async (original) => ({
  ...(await original()),
  openCommandPalette: host.palette,
}));

import { startBoardThread } from "./useBoardNewThread";

const ENV = EnvironmentId.make("env");
const ref = (project: string) => scopeProjectRef(ENV, ProjectId.make(project));

function routerAt(params: Record<string, string>): AnyRouter {
  return { state: { matches: [{ params }] } } as never;
}

function member(project: string, environment = "env", archived = false) {
  return {
    environmentId: EnvironmentId.make(environment),
    id: ProjectId.make(project),
    archivedAt: archived ? "2026-11-29T10:00:00.000Z" : null,
    workspaceRoot: `/workspace/${project}`,
    repositoryIdentity: null,
  };
}

/** A swimlane's group: its representative first, then the other members. */
function group(...members: ReturnType<typeof member>[]): SidebarProjectSnapshot {
  const [representative] = members;
  return {
    ...representative,
    projectKey: representative!.id,
    memberProjects: members,
    memberProjectRefs: members.map((entry) => scopeProjectRef(entry.environmentId, entry.id)),
  } as never;
}

function reset(): Disposable {
  const drafts = useComposerDraftStore.getState().draftThreadsByThreadKey;
  const clear = () => {
    host.defaultRef = null;
    host.archived.clear();
    host.shellProjects.clear();
    host.handler.mockReset();
    host.handler.mockResolvedValue({ draftId: "draft", threadId: "thread" });
    host.palette.mockReset();
    useBoardLevels.setState({ flyoutOpen: false, threadFocus: false });
    useComposerDraftStore.setState({ draftThreadsByThreadKey: drafts });
  };
  clear();
  return { [Symbol.dispose]: clear };
}

function addDraft(draftId: string, project: string) {
  useComposerDraftStore.setState({
    draftThreadsByThreadKey: {
      ...useComposerDraftStore.getState().draftThreadsByThreadKey,
      [DraftId.make(draftId)]: {
        threadId: ThreadId.make(`${draftId}-thread`),
        environmentId: ENV,
        projectId: ProjectId.make(project),
        logicalProjectKey: project,
        createdAt: "2026-11-29T10:00:00.000Z",
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        envMode: "local",
        startFromOrigin: false,
      },
    },
  });
}

describe("startBoardThread", () => {
  it("starts in the swimlane's project, ahead of the stage and the default", () => {
    using _reset = reset();
    host.defaultRef = ref("default");
    host.shellProjects.set("on-stage", "stage");
    startBoardThread(
      routerAt({ environmentId: "env", threadId: "on-stage" }),
      group(member("swimlane")),
    );
    expect(host.handler).toHaveBeenCalledExactlyOnceWith(ref("swimlane"));
  });

  it("in a swimlane, prefers the member the thread on stage belongs to", () => {
    using _reset = reset();
    host.shellProjects.set("on-stage", "remote-copy");
    startBoardThread(
      routerAt({ environmentId: "env", threadId: "on-stage" }),
      group(member("local-copy"), member("remote-copy")),
    );
    expect(host.handler).toHaveBeenCalledExactlyOnceWith(ref("remote-copy"));
  });

  it("in a swimlane, skips an archived member for an open one", () => {
    using _reset = reset();
    startBoardThread(
      routerAt({}),
      group(member("local-copy", "env", true), member("remote-copy", "remote")),
    );
    expect(host.handler).toHaveBeenCalledExactlyOnceWith(
      scopeProjectRef(EnvironmentId.make("remote"), ProjectId.make("remote-copy")),
    );
  });

  it("starts in the project of the thread on stage, ahead of the default", () => {
    using _reset = reset();
    host.defaultRef = ref("default");
    host.shellProjects.set("on-stage", "stage");
    startBoardThread(routerAt({ environmentId: "env", threadId: "on-stage" }));
    expect(host.handler).toHaveBeenCalledExactlyOnceWith(ref("stage"));
  });

  it("starts in the project of the draft on stage, ahead of the default", () => {
    using _reset = reset();
    host.defaultRef = ref("default");
    addDraft("draft-on-stage", "draft-project");
    startBoardThread(routerAt({ draftId: "draft-on-stage" }));
    expect(host.handler).toHaveBeenCalledExactlyOnceWith(ref("draft-project"));
  });

  it("passes over an archived project on stage for the default", () => {
    using _reset = reset();
    host.defaultRef = ref("default");
    host.shellProjects.set("on-stage", "stage");
    host.archived.add("stage");
    startBoardThread(routerAt({ environmentId: "env", threadId: "on-stage" }));
    expect(host.handler).toHaveBeenCalledExactlyOnceWith(ref("default"));
  });

  it("starts in the default (last used, else first) with nothing on stage", () => {
    using _reset = reset();
    host.defaultRef = ref("default");
    startBoardThread(routerAt({}));
    expect(host.handler).toHaveBeenCalledExactlyOnceWith(ref("default"));
  });

  it("asks for a project when there is none to start in", () => {
    using _reset = reset();
    host.shellProjects.set("on-stage", "stage");
    host.archived.add("stage");
    startBoardThread(routerAt({ environmentId: "env", threadId: "on-stage" }));
    startBoardThread(routerAt({}), group(member("gone", "env", true)));
    expect(host.handler).not.toHaveBeenCalled();
    expect(host.palette).toHaveBeenCalledTimes(2);
    expect(host.palette).toHaveBeenCalledWith({ open: "new-thread-in" });
  });

  it("closes the board flyout, even when the draft it opens is already on stage", () => {
    using _reset = reset();
    host.defaultRef = ref("default");
    useBoardLevels.setState({ flyoutOpen: true });
    startBoardThread(routerAt({}));
    expect(useBoardLevels.getState().flyoutOpen).toBe(false);
  });

  it("focuses the composer of the draft it opens, so the next keys type into it", async () => {
    using _reset = reset();
    host.defaultRef = ref("default");
    const stage = document.createElement("div");
    stage.setAttribute("data-board-stage", "");
    stage.innerHTML = '<div contenteditable="true" data-testid="composer-editor"></div>';
    document.body.append(stage);
    using _stage = { [Symbol.dispose]: () => stage.remove() };
    startBoardThread(routerAt({ draftId: "already-open" }));
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute("data-testid")).toBe("composer-editor"),
    );
  });
});
