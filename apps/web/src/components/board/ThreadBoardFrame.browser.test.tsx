import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  type AnyRouter,
} from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useRightPanelStore } from "../../rightPanelStore";

const boardRender = vi.hoisted(() => vi.fn());
const settings = vi.hoisted(() => ({ threadBoardEnabled: true }));

// The real board reads every thread shell; this stand-in shows what the frame hands it.
vi.mock(import("./ThreadBoardPage"), () => ({
  ThreadBoardPage: (props: { placement: string; stageCardKey: string | null; inert: boolean }) => {
    boardRender(props);
    return (
      <section
        aria-label="Board"
        data-placement={props.placement}
        data-stage-card={props.stageCardKey ?? ""}
        inert={props.inert}
      />
    );
  },
}));
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useProjects: (() => [{}]) as never,
}));
vi.mock(import("../../hooks/useSettings"), async (original) => ({
  ...(await original()),
  useClientSettings: ((select: (value: typeof settings) => unknown) => select(settings)) as never,
}));

import { ThreadBoardFrame } from "./ThreadBoardFrame";

const THREAD_PATH = "/environment-1/thread-1";
const DRAFT_PATH = "/draft/draft-1";

function Composer() {
  const [text, setText] = useState("");
  return (
    <textarea
      aria-label="Composer"
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  );
}

function StageView() {
  return (
    <main>
      <Composer />
      <button
        type="button"
        onKeyDown={(event) => {
          if (event.key === "Escape") event.preventDefault();
        }}
      >
        Claims Esc
      </button>
      <button type="button">Plain</button>
      <div role="menu" tabIndex={-1} aria-label="Open menu" />
      <p>Transcript text</p>
    </main>
  );
}

// The real routes' shape: the frame around a layout that renders the matched view.
function createTestRouter(path: string): AnyRouter {
  const root = createRootRoute({
    component: () => (
      <ThreadBoardFrame>
        <Outlet />
      </ThreadBoardFrame>
    ),
  });
  const view = (routePath: string, component: () => ReactNode) =>
    createRoute({ getParentRoute: () => root, path: routePath, component });
  return createRouter({
    routeTree: root.addChildren([
      view("/", () => null),
      view("/$environmentId/$threadId", StageView),
      view("/draft/$draftId", StageView),
      view("/issues", StageView),
      view("/settings/general", () => <p>Settings</p>),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
    disableGlobalCatchBoundary: true,
  });
}

async function renderFrame(path: string) {
  const router = createTestRouter(path);
  await router.load();
  const screen = await render(<RouterProvider router={router} />, { router: false });
  return Object.assign(screen, {
    router,
    pathname: () => router.history.location.pathname,
  });
}

const board = () => page.getByRole("region", { name: "Board" }).element() as HTMLElement;
const blurFocus = () => (document.activeElement as HTMLElement | null)?.blur();

function openRightPanel(threadKey: string): Disposable {
  const initial = useRightPanelStore.getState().byThreadKey;
  useRightPanelStore.setState({
    byThreadKey: { ...initial, [threadKey]: { isOpen: true, activeSurfaceId: null, surfaces: [] } },
  });
  return { [Symbol.dispose]: () => useRightPanelStore.setState({ byThreadKey: initial }) };
}

function addDraft(): Disposable {
  const initial = useComposerDraftStore.getState().draftThreadsByThreadKey;
  useComposerDraftStore.setState({
    draftThreadsByThreadKey: {
      ...initial,
      [DraftId.make("draft-1")]: {
        threadId: ThreadId.make("draft-thread"),
        environmentId: EnvironmentId.make("environment-1"),
        projectId: ProjectId.make("project-1"),
        logicalProjectKey: "project-1",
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
  return {
    [Symbol.dispose]: () => useComposerDraftStore.setState({ draftThreadsByThreadKey: initial }),
  };
}

describe("ThreadBoardFrame layout", () => {
  it("renders upstream's layout alone with the toggle off", async () => {
    settings.threadBoardEnabled = false;
    using _restore = { [Symbol.dispose]: () => void (settings.threadBoardEnabled = true) };
    await page.viewport(1280, 800);
    await using screen = await renderFrame(THREAD_PATH);
    await expect.element(screen.getByRole("textbox", { name: "Composer" })).toBeVisible();
    expect(screen.container.querySelector("[data-board-stage]")).toBeNull();
    expect(page.getByRole("region", { name: "Board" }).query()).toBeNull();
  });

  it("lets the board fill the window at home, with the stage still mounted for overlays", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame("/");
    expect(board().dataset.placement).toBe("full");
    const stage = screen.container.querySelector<HTMLElement>("[data-board-stage]");
    expect(stage).not.toBeNull();
    expect(stage!.classList.contains("hidden")).toBe(false);
    expect(screen.getByRole("button", { name: /back to the board/i }).query()).toBeNull();
  });

  it("narrows the board beside a thread, with the way back after the view", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame(THREAD_PATH);
    expect(board().dataset.placement).toBe("beside");
    expect(board().dataset.stageCard).toBe("environment-1:thread-1");
    const close = screen.getByRole("button", { name: "Close, back to the board (Esc)" });
    // Electron applies drag regions in DOM order; the button must come after the view's title bar.
    const stage = screen.container.querySelector("[data-board-stage]")!;
    expect(stage.lastElementChild?.contains(close.element())).toBe(true);

    await userEvent.click(close);
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("keeps the board alone, inert, behind Settings opened from home", async () => {
    await page.viewport(1280, 800);
    await using _screen = await renderFrame("/settings/general");
    expect(board().dataset.placement).toBe("full");
    expect(board().hasAttribute("inert")).toBe(true);
  });

  it("keeps a page's place on the stage behind Settings opened from it", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame("/issues");
    expect(board().dataset.placement).toBe("beside");
    await screen.router.navigate({ to: "/settings/general" });
    await vi.waitFor(() => expect(board().hasAttribute("inert")).toBe(true));
    expect(board().dataset.placement).toBe("beside");
  });

  it("shows the board or the stage on a narrow window, with a back arrow", async () => {
    await page.viewport(800, 800);
    await using screen = await renderFrame(THREAD_PATH);
    expect(board().dataset.placement).toBe("hidden");
    await expect.element(screen.getByRole("button", { name: "Back to the board" })).toBeVisible();
  });

  it("steps the board aside while the thread's right panel is open", async () => {
    await page.viewport(1280, 800);
    using _panel = openRightPanel("environment-1:thread-1");
    await using _screen = await renderFrame(THREAD_PATH);
    expect(board().dataset.placement).toBe("hidden");
  });

  it("does not re-render the board while you type on the stage", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame(THREAD_PATH);
    const rendersBefore = boardRender.mock.calls.length;
    await userEvent.type(screen.getByRole("textbox", { name: "Composer" }), "hello");
    expect(boardRender).toHaveBeenCalledTimes(rendersBefore);
  });
});

describe("Esc on the stage", () => {
  it("goes straight back from an empty composer, which opening a thread focuses", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    await userEvent.click(screen.getByRole("textbox", { name: "Composer" }));
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("lets a field with text take the first Esc, and goes back on the second", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    const composer = screen.getByRole("textbox", { name: "Composer" });
    await userEvent.type(composer, "half a thought");
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe(THREAD_PATH);
    expect(document.activeElement).not.toBe(composer.element());

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("goes back from a draft", async () => {
    using _draft = addDraft();
    await using screen = await renderFrame(DRAFT_PATH);
    blurFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("leaves an Esc that something else claimed", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    await userEvent.click(screen.getByRole("button", { name: "Claims Esc" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe(THREAD_PATH);
  });

  it("leaves Esc to an open popup", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    (screen.getByRole("menu", { name: "Open menu" }).element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe(THREAD_PATH);
  });

  it("lets the find bar close first", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    const findBar = document.createElement("div");
    findBar.setAttribute("data-thread-find-bar", "");
    document.body.append(findBar);
    using _findBar = { [Symbol.dispose]: () => findBar.remove() };
    blurFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe(THREAD_PATH);
  });

  it("clears a text selection first", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    blurFocus();
    window.getSelection()!.selectAllChildren(screen.getByText("Transcript text").element());
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe(THREAD_PATH);
    expect(window.getSelection()!.isCollapsed).toBe(true);

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("leaves the thread's right panel level alone, on a thread and on a draft", async () => {
    using _thread = openRightPanel("environment-1:thread-1");
    using _draftPanel = openRightPanel("environment-1:draft-thread");
    using _draft = addDraft();
    for (const path of [THREAD_PATH, DRAFT_PATH]) {
      await using screen = await renderFrame(path);
      blurFocus();
      await userEvent.keyboard("{Escape}");
      expect(screen.pathname()).toBe(path);
    }
  });

  it("leaves pages their own Esc, and says so on the close button", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame("/issues");
    await expect
      .element(screen.getByRole("button", { name: "Close, back to the board", exact: true }))
      .toBeVisible();
    blurFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe("/issues");
  });
});
