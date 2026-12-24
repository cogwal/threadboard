// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
import { parseScopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useNavigate,
  type AnyRouter,
} from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { compileResolvedKeybindingsConfig } from "@t3tools/shared/keybindings";
import type * as Atom from "effect/reactivity/Atom";

import { render } from "../../../test/render";
import { registerModelPickerContent } from "../../modelPickerVisibility";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { selectThreadRightPanelState, useRightPanelStore } from "../../rightPanelStore";
import { registerCommands } from "../../shortcuts/dispatcher";
import { useTerminalUiStateStore } from "../../terminalUiStateStore";
import { setBoardFlyoutOpen, setThreadFocus, useBoardLevels } from "./boardLevels";

const boardRender = vi.hoisted(() => vi.fn());
const frameRender = vi.hoisted(() => vi.fn());
const settings = vi.hoisted(() => ({ threadBoardEnabled: true }));
const startBoardThread = vi.hoisted(() => vi.fn());

// The real board reads every thread shell; this stand-in shows what the frame hands it.
vi.mock(import("./ThreadBoardPage"), () => ({
  ThreadBoardPage: (props: {
    placement: string;
    strip?: boolean;
    stageCardKey: string | null;
    inert: boolean;
  }) => {
    boardRender(props);
    const navigate = useNavigate();
    return (
      <>
        {props.strip ? (
          <nav
            aria-label="Folded board"
            data-board-strip=""
            data-stage-card={props.stageCardKey ?? ""}
          />
        ) : null}
        <section
          aria-label="Board"
          data-board-surface=""
          data-placement={props.placement}
          data-stage-card={props.stageCardKey ?? ""}
          inert={props.inert}
        >
          <button
            type="button"
            onClick={() =>
              void navigate({
                to: "/$environmentId/$threadId",
                params: { environmentId: "environment-1", threadId: "thread-2" },
              })
            }
          >
            Card of thread 2
          </button>
        </section>
      </>
    );
  },
}));
// The frame calls this once per render, so it counts the frame's own renders (React Compiler
// keeps the board's element when its props are unchanged, so board renders alone do not).
vi.mock(import("./useBoardStageTracking"), async (original) => {
  const { useBoardStageTracking } = await original();
  return {
    useBoardStageTracking: (target) => {
      frameRender();
      useBoardStageTracking(target);
    },
  };
});
// The keybindings the frame and the dispatcher read, settable per test.
vi.mock(import("../../state/server"), async (original) => {
  const Atom = await import("effect/reactivity/Atom");
  return {
    ...(await original()),
    primaryServerKeybindingsAtom: Atom.make<ResolvedKeybindingsConfig>([]).pipe(
      Atom.keepAlive,
    ) as never,
  };
});
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useProjects: (() => [{}]) as never,
}));
// New threads go through upstream's draft flow (ThreadBoardNewThread.browser.test.tsx).
vi.mock(import("./useBoardNewThread"), () => ({
  startBoardThread,
  useBoardNewThread: () => () => {},
}));
vi.mock(import("../../hooks/useSettings"), async (original) => ({
  ...(await original()),
  useClientSettings: ((select: (value: typeof settings) => unknown) => select(settings)) as never,
}));

import { ThreadBoardFrame } from "./ThreadBoardFrame";
import { openPalettePopup } from "./boardTestPalette";

const THREAD_PATH = "/environment-1/thread-1";
const DRAFT_PATH = "/draft/draft-1";

// Writes the draft store as the real composer does, so a frame subscribed to the whole store
// re-renders (and fails the typing tests).
const THREAD_REF = scopeThreadRef(EnvironmentId.make("environment-1"), ThreadId.make("thread-1"));
function Composer() {
  const [text, setText] = useState("");
  return (
    <textarea
      aria-label="Composer"
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        useComposerDraftStore.getState().setPrompt(THREAD_REF, event.target.value);
      }}
    />
  );
}

const rightPanelToggles = vi.hoisted(() => vi.fn());

// The real composer is a ProseMirror editor, which prevents the default of every Esc; when its
// own menu is open it also stops the Esc from propagating, as the real composer does.
const editorMenu = { open: false };
function RichComposer() {
  const editor = useEditor({
    extensions: [StarterKit],
    editorProps: {
      attributes: { "aria-label": "Rich composer", role: "textbox" },
      handleKeyDown: (_view, event) => {
        if (event.key !== "Escape" || !editorMenu.open) return false;
        editorMenu.open = false;
        event.preventDefault();
        event.stopPropagation();
        return true;
      },
    },
  });
  return <EditorContent editor={editor} />;
}

function StageView() {
  return (
    <main>
      <Composer />
      <RichComposer />
      <button
        type="button"
        onKeyDown={(event) => {
          if (event.key === "Escape") event.preventDefault();
        }}
      >
        Claims Esc
      </button>
      <button type="button">Plain</button>
      {/* Upstream's panel toggle, which closes the panel its own way (mini player and all). */}
      <button
        type="button"
        data-right-panel-toggle
        onClick={() => {
          rightPanelToggles();
          const panels = useRightPanelStore.getState();
          for (const key of Object.keys(panels.byThreadKey)) {
            panels.close(parseScopedThreadKey(key)!);
          }
        }}
      >
        Toggle right panel
      </button>
      <div role="menu" tabIndex={-1} aria-label="Open menu" />
      <p>Transcript text</p>
    </main>
  );
}

// The Issues page: the stage's controls plus its panel toggle, pressed while an issue is open.
function IssuesView() {
  const [panelOpen, setPanelOpen] = useState(issuePanel.open);
  return (
    <>
      <StageView />
      <button
        type="button"
        data-right-panel-toggle
        aria-pressed={panelOpen}
        onClick={() => setPanelOpen(!panelOpen)}
      >
        Issue panel
      </button>
    </>
  );
}
const issuePanel = { open: false };

// The app's routes load asynchronously, so the address changes before the matches do; a test
// holds this gate to see the frame in between.
const settingsLoad = { gate: Promise.resolve() };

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
      view("/issues", IssuesView),
      view("/pull-requests", StageView),
      createRoute({
        getParentRoute: () => root,
        path: "/settings/general",
        beforeLoad: () => settingsLoad.gate,
        component: () => <p>Settings</p>,
      }),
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
const strip = () => page.getByRole("navigation", { name: "Folded board" }).query();
const stageLevel = (screen: { container: HTMLElement }) =>
  screen.container.querySelector<HTMLElement>("[data-board-stage]")!.dataset.boardLevel;
const blurFocus = () => (document.activeElement as HTMLElement | null)?.blur();

function openRightPanel(threadKey: string, options: { maximized?: true } = {}): Disposable {
  const initial = useRightPanelStore.getState().byThreadKey;
  useRightPanelStore.setState({
    byThreadKey: {
      ...useRightPanelStore.getState().byThreadKey,
      [threadKey]: { isOpen: true, activeSurfaceId: null, surfaces: [], ...options },
    },
  });
  return { [Symbol.dispose]: () => useRightPanelStore.setState({ byThreadKey: initial }) };
}

const panelOf = (threadKey: string) =>
  selectThreadRightPanelState(
    useRightPanelStore.getState().byThreadKey,
    parseScopedThreadKey(threadKey),
  );

// The board's levels are module state; each test starts on level 2 with nothing slid over.
function resetLevels(): Disposable {
  const reset = () => useBoardLevels.setState({ threadFocus: false, flyoutOpen: false });
  reset();
  return { [Symbol.dispose]: reset };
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

  it("hands the board a card's thread and its place beside it in the same render", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame("/");
    boardRender.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Card of thread 2" }));
    await vi.waitFor(() => expect(board().dataset.placement).toBe("beside"));
    // A render beside the stage without the thread swaps lanes and back, remounting every card.
    expect(
      boardRender.mock.calls
        .map(([props]) => `${props.placement} ${props.stageCardKey}`)
        .filter((state) => state === "beside null"),
    ).toEqual([]);
    expect(board().dataset.stageCard).toBe("environment-1:thread-2");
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

  it("leaves the full board's layout alone while Settings opens over it and closes", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame("/");
    const loading = Promise.withResolvers<void>();
    settingsLoad.gate = loading.promise;
    using _gate = { [Symbol.dispose]: () => void (settingsLoad.gate = Promise.resolve()) };
    boardRender.mockClear();
    const opening = screen.router.navigate({ to: "/settings/general" });
    // The address has changed, and Settings is still loading.
    await vi.waitFor(() => expect(screen.router.state.location.pathname).toBe("/settings/general"));
    loading.resolve();
    await opening;
    await vi.waitFor(() => expect(board().hasAttribute("inert")).toBe(true));
    await screen.router.navigate({ to: "/" });
    await vi.waitFor(() => expect(board().hasAttribute("inert")).toBe(false));
    const placements = boardRender.mock.calls.map(([props]) => props.placement);
    expect(new Set(placements)).toEqual(new Set(["full"]));
  });

  it("shows the board or the stage on a narrow window, with a back arrow", async () => {
    await page.viewport(800, 800);
    await using screen = await renderFrame(THREAD_PATH);
    expect(board().dataset.placement).toBe("hidden");
    await expect.element(screen.getByRole("button", { name: "Back to the board" })).toBeVisible();
  });

  it.each([DRAFT_PATH, "/issues"])(
    "goes back to the board from %s on a narrow window, by the back arrow or Esc",
    async (path) => {
      await page.viewport(800, 800);
      using _draft = addDraft();
      await using screen = await renderFrame(path);
      expect(board().dataset.placement).toBe("hidden");
      await userEvent.click(screen.getByRole("button", { name: "Back to the board" }));
      await vi.waitFor(() => expect(board().dataset.placement).toBe("full"));
      expect(screen.pathname()).toBe("/");

      await screen.router.navigate({ to: path });
      await vi.waitFor(() => expect(board().dataset.placement).toBe("hidden"));
      blurFocus();
      await userEvent.keyboard("{Escape}");
      await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
      expect(board().dataset.placement).toBe("full");
    },
  );

  it("folds the board to the strip when the thread's right panel opens, and back", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    await using screen = await renderFrame(THREAD_PATH);
    expect(stageLevel(screen)).toBe("stage");
    expect(strip()).toBeNull();

    const panel = openRightPanel("environment-1:thread-1");
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("tools"));
    expect(board().dataset.placement).toBe("hidden");
    expect(strip()?.dataset.stageCard).toBe("environment-1:thread-1");
    // At level 3 the board is already folded: no thread focus control.
    expect(screen.getByRole("button", { name: "Give the thread the window" }).query()).toBeNull();

    panel[Symbol.dispose]();
    await vi.waitFor(() => expect(board().dataset.placement).toBe("beside"));
    expect(strip()).toBeNull();
  });

  it("keeps the strip while the tool is maximized", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1", { maximized: true });
    await using screen = await renderFrame(THREAD_PATH);
    expect(stageLevel(screen)).toBe("tool-focus");
    expect(strip()).not.toBeNull();
    expect(board().dataset.placement).toBe("hidden");
  });

  it("gives the thread the window with ⤢, folding the board to the strip", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    await using screen = await renderFrame(THREAD_PATH);
    await userEvent.click(screen.getByRole("button", { name: "Give the thread the window" }));
    expect(stageLevel(screen)).toBe("thread-focus");
    expect(board().dataset.placement).toBe("hidden");
    expect(strip()).not.toBeNull();

    await userEvent.click(
      screen.getByRole("button", { name: "Show the board beside the thread (Esc)" }),
    );
    expect(stageLevel(screen)).toBe("stage");
    expect(board().dataset.placement).toBe("beside");
  });

  it("offers no thread focus on a page, and ends it when you leave for the board", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    await using screen = await renderFrame("/issues");
    expect(screen.getByRole("button", { name: "Give the thread the window" }).query()).toBeNull();

    await screen.router.navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: "environment-1", threadId: "thread-1" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Give the thread the window" }));
    await userEvent.click(
      screen.getByRole("button", { exact: true, name: "Close, back to the board" }),
    );
    await vi.waitFor(() => expect(useBoardLevels.getState().threadFocus).toBe(false));
  });

  it("has no strip on a narrow window, even with the tools open", async () => {
    await page.viewport(800, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1");
    await using screen = await renderFrame(THREAD_PATH);
    expect(stageLevel(screen)).toBe("tools");
    expect(board().dataset.placement).toBe("hidden");
    expect(strip()).toBeNull();
    expect(screen.getByRole("button", { name: "Give the thread the window" }).query()).toBeNull();
  });

  it("does not re-render the board while you type on the stage", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame(THREAD_PATH);
    const rendersBefore = boardRender.mock.calls.length;
    const frameRenders = frameRender.mock.calls.length;
    await userEvent.type(screen.getByRole("textbox", { name: "Composer" }), "hello");
    expect(boardRender).toHaveBeenCalledTimes(rendersBefore);
    expect(frameRender).toHaveBeenCalledTimes(frameRenders);
  });

  it("does not re-render the board or its strip while you type beside the tools", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1");
    await using screen = await renderFrame(THREAD_PATH);
    expect(strip()).not.toBeNull();
    const boardRenders = boardRender.mock.calls.length;
    const frameRenders = frameRender.mock.calls.length;
    await userEvent.type(screen.getByRole("textbox", { name: "Composer" }), "hello b");
    expect(useComposerDraftStore.getState().getComposerDraft(THREAD_REF)?.prompt).toBe("hello b");
    expect(boardRender).toHaveBeenCalledTimes(boardRenders);
    expect(frameRender).toHaveBeenCalledTimes(frameRenders);
  });

  it("keeps the stage behind the flyout inert, under it, and free of drag regions", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1");
    await using screen = await renderFrame(THREAD_PATH);
    const stage = screen.container.querySelector<HTMLElement>("[data-board-stage]")!;
    expect(stage.inert).toBe(false);
    setBoardFlyoutOpen(true);
    await vi.waitFor(() => expect(stage.inert).toBe(true));
    expect(stage.className).toContain("z-0");
    expect(stage.className).toContain("[&_.drag-region]:[-webkit-app-region:no-drag]!");
    setBoardFlyoutOpen(false);
    await vi.waitFor(() => expect(stage.inert).toBe(false));
    expect(stage.className).not.toContain("drag-region");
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

  it("goes straight back from the real (ProseMirror) composer when it is empty", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    await userEvent.click(screen.getByRole("textbox", { name: "Rich composer" }));
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("lets the real composer with text take the first Esc, and goes back on the second", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    const editor = screen.getByRole("textbox", { name: "Rich composer" });
    await userEvent.click(editor);
    await userEvent.keyboard("half a thought");
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe(THREAD_PATH);
    expect(document.activeElement).not.toBe(editor.element());

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("leaves an Esc the real composer used to close its own menu", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    await userEvent.click(screen.getByRole("textbox", { name: "Rich composer" }));
    editorMenu.open = true;
    using _menu = { [Symbol.dispose]: () => void (editorMenu.open = false) };
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe(THREAD_PATH);
    expect(editorMenu.open).toBe(false);
  });

  it("steps the right panel back from the real composer too", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1");
    await using screen = await renderFrame(THREAD_PATH);
    await userEvent.click(screen.getByRole("textbox", { name: "Rich composer" }));
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(panelOf("environment-1:thread-1").isOpen).toBe(false));
    expect(screen.pathname()).toBe(THREAD_PATH);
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

  it("steps back one level at a time: tool focus, tools, stage, board", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1", { maximized: true });
    await using screen = await renderFrame(THREAD_PATH);
    expect(stageLevel(screen)).toBe("tool-focus");
    blurFocus();

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("tools"));
    expect(panelOf("environment-1:thread-1").maximized).toBeUndefined();

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("stage"));
    expect(panelOf("environment-1:thread-1").isOpen).toBe(false);
    expect(screen.pathname()).toBe(THREAD_PATH);

    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("closes a draft's right panel before going back", async () => {
    using _levels = resetLevels();
    using _draft = addDraft();
    using _panel = openRightPanel("environment-1:draft-thread");
    await using screen = await renderFrame(DRAFT_PATH);
    blurFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(panelOf("environment-1:draft-thread").isOpen).toBe(false));
    expect(screen.pathname()).toBe(DRAFT_PATH);
  });

  it("ends thread focus before going back", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    await using screen = await renderFrame(THREAD_PATH);
    setThreadFocus(true);
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("thread-focus"));
    blurFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("stage"));
    expect(screen.pathname()).toBe(THREAD_PATH);
  });

  it("leaves Esc to an open popup while the tools are open", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1");
    await using screen = await renderFrame(THREAD_PATH);
    (screen.getByRole("menu", { name: "Open menu" }).element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    expect(panelOf("environment-1:thread-1").isOpen).toBe(true);
  });

  it("goes back from Issues once a focused field lets go, even an empty one", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame("/issues");
    await expect
      .element(screen.getByRole("button", { name: "Close, back to the board (Esc)" }))
      .toBeVisible();
    // Like Workflows' "New file" field, which closes on Esc without claiming it.
    const field = screen.getByRole("textbox", { name: "Composer" }).element() as HTMLElement;
    field.focus();
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe("/issues");
    expect(document.activeElement).not.toBe(field);
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("closes an open issue's panel before leaving Issues", async () => {
    await page.viewport(1280, 800);
    issuePanel.open = true;
    using _panel = { [Symbol.dispose]: () => void (issuePanel.open = false) };
    await using screen = await renderFrame("/issues");
    const toggle = screen.getByRole("button", { name: "Issue panel" });
    blurFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.pathname()).toBe("/issues");
    blurFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("goes back to the board from Pull requests, ahead of upstream's Esc into history", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame(THREAD_PATH);
    using _upstream = registerUpstreamPullRequestsEscape(screen.router);
    screen.router.history.push("/pull-requests");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/pull-requests"));
    await expect
      .element(screen.getByRole("button", { name: "Close, back to the board (Esc)" }))
      .toBeVisible();
    blurFocus();
    await userEvent.keyboard("{Escape}");
    // Upstream's alone would have gone back to the thread.
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });

  it("leaves Esc on Settings to Settings", async () => {
    await page.viewport(1280, 800);
    await using screen = await renderFrame("/pull-requests");
    await screen.router.navigate({ to: "/settings/general" });
    await vi.waitFor(() => expect(board().hasAttribute("inert")).toBe(true));
    blurFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.pathname()).toBe("/settings/general");
  });
});

describe("The board flyout", () => {
  it("slides the board over the work with B while it is folded, and back with B", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1");
    await using screen = await renderFrame(THREAD_PATH);
    blurFocus();
    await userEvent.keyboard("b");
    await vi.waitFor(() => expect(board().dataset.placement).toBe("flyout"));
    expect(screen.container.querySelector("[data-board-scrim]")).not.toBeNull();
    // The strip stays beside the flyout.
    expect(strip()).not.toBeNull();

    blurFocus();
    await userEvent.keyboard("b");
    await vi.waitFor(() => expect(board().dataset.placement).toBe("hidden"));
  });

  it("closes on Esc before the right panel does", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1");
    await using _screen = await renderFrame(THREAD_PATH);
    setBoardFlyoutOpen(true);
    await vi.waitFor(() => expect(board().dataset.placement).toBe("flyout"));
    blurFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(board().dataset.placement).toBe("hidden"));
    expect(panelOf("environment-1:thread-1").isOpen).toBe(true);
  });

  it("closes on a click outside", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1");
    await using screen = await renderFrame(THREAD_PATH);
    setBoardFlyoutOpen(true);
    await vi.waitFor(() => expect(board().dataset.placement).toBe("flyout"));
    (screen.container.querySelector("[data-board-scrim]") as HTMLElement).click();
    await vi.waitFor(() => expect(board().dataset.placement).toBe("hidden"));
  });

  it("puts a picked card on the stage and closes", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    setThreadFocus(true);
    await using screen = await renderFrame(THREAD_PATH);
    setBoardFlyoutOpen(true);
    await vi.waitFor(() => expect(board().dataset.placement).toBe("flyout"));
    await userEvent.click(screen.getByRole("button", { name: "Card of thread 2" }));
    await vi.waitFor(() => expect(screen.pathname()).toBe("/environment-1/thread-2"));
    await vi.waitFor(() => expect(board().dataset.placement).toBe("hidden"));
    expect(useBoardLevels.getState().flyoutOpen).toBe(false);
  });

  it("ignores B while you type, and while the board is beside the stage", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    await using screen = await renderFrame(THREAD_PATH);
    blurFocus();
    await userEvent.keyboard("b");
    expect(useBoardLevels.getState().flyoutOpen).toBe(false);

    setThreadFocus(true);
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("thread-focus"));
    const composer = screen.getByRole("textbox", { name: "Composer" });
    await userEvent.type(composer, "b");
    expect(useBoardLevels.getState().flyoutOpen).toBe(false);
    expect((composer.element() as HTMLTextAreaElement).value).toBe("b");
  });

  it("leaves B alone on pages", async () => {
    await page.viewport(1280, 800);
    using _levels = resetLevels();
    setThreadFocus(true);
    await using screen = await renderFrame("/issues");
    blurFocus();
    await userEvent.keyboard("b");
    expect(useBoardLevels.getState().flyoutOpen).toBe(false);
    expect(screen.pathname()).toBe("/issues");
  });

  it("shows the board over the whole stage on a narrow window", async () => {
    await page.viewport(800, 800);
    using _levels = resetLevels();
    await using _screen = await renderFrame(THREAD_PATH);
    expect(board().dataset.placement).toBe("hidden");
    blurFocus();
    await userEvent.keyboard("b");
    await vi.waitFor(() => expect(board().dataset.placement).toBe("flyout"));
    expect(strip()).toBeNull();
  });
});

function press(init: KeyboardEventInit) {
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
  );
}

/** Puts `html` in the page and focuses its first button, until disposed. */
function inject(html: string): Disposable {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  host.querySelector("button")?.focus();
  return { [Symbol.dispose]: () => host.remove() };
}

function useKeybindings(rules: Parameters<typeof compileResolvedKeybindingsConfig>[0]): Disposable {
  // Writable here: the mock above replaces the derived atom with a plain one.
  const atom = primaryServerKeybindingsAtom as unknown as Atom.Writable<ResolvedKeybindingsConfig>;
  appAtomRegistry.set(atom, compileResolvedKeybindingsConfig(rules));
  return { [Symbol.dispose]: () => appAtomRegistry.set(atom, []) };
}

const flyoutOpen = () => useBoardLevels.getState().flyoutOpen;

describe("Esc and B guards", () => {
  // B works while the board is folded; thread focus folds it without a right panel.
  async function renderFolded() {
    await page.viewport(1280, 800);
    const screen = await renderFrame(THREAD_PATH);
    setThreadFocus(true);
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("thread-focus"));
    blurFocus();
    return screen;
  }

  it("reads B by its key on any layout, and leaves Shift+B, repeats and IME keys alone", async () => {
    using _levels = resetLevels();
    await using _screen = await renderFolded();
    for (const init of [
      { key: "B", code: "KeyB", shiftKey: true },
      { key: "b", code: "KeyB", repeat: true },
      { key: "b", code: "KeyB", isComposing: true },
      { key: "b", code: "KeyB", keyCode: 229 },
    ]) {
      press(init);
      expect(flyoutOpen(), JSON.stringify(init)).toBe(false);
    }
    press({ key: "и", code: "KeyB" });
    expect(flyoutOpen()).toBe(true);
  });

  it("leaves B to a keybinding on it, even one the chat resolves", async () => {
    using _levels = resetLevels();
    using _bindings = useKeybindings([{ key: "b", command: "chat.new" }]);
    await using _screen = await renderFolded();
    press({ key: "b", code: "KeyB" });
    expect(flyoutOpen()).toBe(false);
  });

  it("leaves B to the right panel's launcher letters", async () => {
    using _levels = resetLevels();
    await using _screen = await renderFolded();
    using _launcher = inject('<div data-surface-launcher-keys="BDT"></div>');
    press({ key: "b", code: "KeyB" });
    expect(flyoutOpen()).toBe(false);
  });

  it("leaves Esc and B to the terminal, the browser page, the palette and the model picker", async () => {
    using _levels = resetLevels();
    await using screen = await renderFolded();
    const owners = [
      '<div data-terminal-owner="drawer"><button>Terminal</button></div>',
      '<div data-preview-panel-mode="inline"><div data-preview-view></div><button>Page</button></div>',
    ];
    // Both keys act synchronously, so the levels show at once whether they were taken.
    const pressBoth = (owner: string) => {
      press({ key: "b", code: "KeyB" });
      expect(flyoutOpen(), owner).toBe(false);
      press({ key: "Escape" });
      expect(useBoardLevels.getState().threadFocus, owner).toBe(true);
      expect(screen.pathname(), owner).toBe(THREAD_PATH);
    };
    for (const html of owners) {
      using _owner = inject(html);
      pressBoth(html);
    }
    {
      using _palette = openPalettePopup();
      pressBoth("palette");
    }
    const unregister = registerModelPickerContent(document);
    using _picker = { [Symbol.dispose]: unregister };
    pressBoth("model picker");
  });

  it("ignores a repeated or composing Esc", async () => {
    await using screen = await renderFrame(THREAD_PATH);
    blurFocus();
    for (const init of [
      { key: "Escape", repeat: true },
      { key: "Escape", isComposing: true },
      { key: "Escape", keyCode: 229 },
    ]) {
      press(init);
      expect(screen.pathname(), JSON.stringify(init)).toBe(THREAD_PATH);
    }
  });

  it("steps back with focus inside the right panel, which maximizing moves it into", async () => {
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1", { maximized: true });
    await page.viewport(1280, 800);
    await using screen = await renderFrame(THREAD_PATH);
    using _diff = inject('<div data-preview-panel-mode="inline"><button>Diff file</button></div>');
    press({ key: "b", code: "KeyB" });
    expect(flyoutOpen()).toBe(true);
    press({ key: "Escape" });
    expect(flyoutOpen()).toBe(false);
    (document.querySelector("[data-preview-panel-mode] button") as HTMLElement).focus();
    press({ key: "Escape" });
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("tools"));
  });

  it("closes the panel through upstream's toggle", async () => {
    using _levels = resetLevels();
    using _panel = openRightPanel("environment-1:thread-1");
    rightPanelToggles.mockClear();
    await page.viewport(1280, 800);
    await using screen = await renderFrame(THREAD_PATH);
    blurFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("stage"));
    expect(rightPanelToggles).toHaveBeenCalledOnce();
  });

  it("skips thread focus a narrow window does not show", async () => {
    using _levels = resetLevels();
    setThreadFocus(true);
    await page.viewport(800, 800);
    await using screen = await renderFrame(THREAD_PATH);
    blurFocus();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.pathname()).toBe("/"));
  });
});

describe("Over the flyout and in the sheet band", () => {
  it("keeps shortcuts for the covered stage from acting while the flyout is open", async () => {
    using _levels = resetLevels();
    using _bindings = useKeybindings([
      { key: "mod+j", command: "terminal.toggle" },
      { key: "mod+k", command: "commandPalette.toggle" },
    ]);
    await page.viewport(1280, 800);
    await using _screen = await renderFrame(THREAD_PATH);
    setThreadFocus(true);
    // The chat's own window listener, mounted after the board's shortcuts as in the app.
    const chat = vi.fn();
    window.addEventListener("keydown", chat, true);
    using _chat = { [Symbol.dispose]: () => window.removeEventListener("keydown", chat, true) };
    const mod = navigator.platform.toLowerCase().includes("mac")
      ? { metaKey: true }
      : { ctrlKey: true };

    press({ key: "j", code: "KeyJ", ...mod });
    expect(chat).toHaveBeenCalledTimes(1);
    setBoardFlyoutOpen(true);
    press({ key: "j", code: "KeyJ", ...mod });
    expect(chat).toHaveBeenCalledTimes(1);
    // App-wide commands still pass.
    press({ key: "k", code: "KeyK", ...mod });
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it("has no strip while the panel is a sheet (900–980px), but keeps it for thread focus", async () => {
    using _levels = resetLevels();
    await page.viewport(940, 800);
    await using screen = await renderFrame(THREAD_PATH);
    setThreadFocus(true);
    await vi.waitFor(() => expect(strip()).not.toBeNull());
    setThreadFocus(false);
    const panel = openRightPanel("environment-1:thread-1");
    using _panel = panel;
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("tools"));
    expect(strip()).toBeNull();
    expect(board().dataset.placement).toBe("hidden");
  });

  it("drops (Esc) from the close button above level 2, and the button in tool focus", async () => {
    using _levels = resetLevels();
    await page.viewport(1280, 800);
    const panel = openRightPanel("environment-1:thread-1");
    using _panel = panel;
    await using screen = await renderFrame(THREAD_PATH);
    await expect
      .element(screen.getByRole("button", { name: "Close, back to the board", exact: true }))
      .toBeVisible();
    useRightPanelStore.getState().setMaximized(THREAD_REF, true);
    await vi.waitFor(() => expect(stageLevel(screen)).toBe("tool-focus"));
    expect(screen.getByRole("button", { name: /^Close, back to the board/ }).query()).toBeNull();
    expect(strip()).not.toBeNull();
  });
});

describe("N for a new thread", () => {
  function started(): Disposable {
    startBoardThread.mockClear();
    return { [Symbol.dispose]: () => startBoardThread.mockClear() };
  }

  it.each(["/", THREAD_PATH, DRAFT_PATH, "/issues"])("opens a draft with N on %s", async (path) => {
    await page.viewport(1280, 800);
    using _started = started();
    using _draft = addDraft();
    await using screen = await renderFrame(path);
    blurFocus();
    await userEvent.keyboard("n");
    expect(startBoardThread).toHaveBeenCalledExactlyOnceWith(screen.router);
  });

  it("opens one from a narrow window's board too", async () => {
    await page.viewport(800, 800);
    using _started = started();
    await using _screen = await renderFrame("/");
    blurFocus();
    press({ key: "n", code: "KeyN" });
    expect(startBoardThread).toHaveBeenCalledOnce();
  });

  it("ignores N while you type, and leaves Shift+N, repeats and IME keys alone", async () => {
    await page.viewport(1280, 800);
    using _started = started();
    await using screen = await renderFrame(THREAD_PATH);
    const composer = screen.getByRole("textbox", { name: "Composer" });
    await userEvent.type(composer, "n");
    expect((composer.element() as HTMLTextAreaElement).value).toBe("n");
    blurFocus();
    for (const init of [
      { key: "N", code: "KeyN", shiftKey: true },
      { key: "n", code: "KeyN", metaKey: true },
      { key: "n", code: "KeyN", repeat: true },
      { key: "n", code: "KeyN", isComposing: true },
      { key: "n", code: "KeyN", keyCode: 229 },
    ]) {
      press(init);
      expect(startBoardThread, JSON.stringify(init)).not.toHaveBeenCalled();
    }
    // By its key on any layout.
    press({ key: "т", code: "KeyN" });
    expect(startBoardThread).toHaveBeenCalledOnce();
  });

  it("leaves N to a keybinding on it and to the right panel's launcher letters", async () => {
    await page.viewport(1280, 800);
    using _started = started();
    await using _screen = await renderFrame(THREAD_PATH);
    blurFocus();
    {
      using _bindings = useKeybindings([{ key: "n", command: "chat.find" }]);
      press({ key: "n", code: "KeyN" });
    }
    {
      using _launcher = inject('<div data-surface-launcher-keys="BNT"></div>');
      press({ key: "n", code: "KeyN" });
    }
    expect(startBoardThread).not.toHaveBeenCalled();
  });

  it("starts from the board or nowhere, never from inside the stage", async () => {
    await page.viewport(1280, 800);
    using _started = started();
    await using screen = await renderFrame(THREAD_PATH);
    // Typing "no, …" with focus on the transcript or a chat control is not a new thread.
    (screen.getByRole("button", { name: "Plain" }).element() as HTMLElement).focus();
    await userEvent.keyboard("n");
    expect(startBoardThread).not.toHaveBeenCalled();
    (screen.getByRole("button", { name: "Card of thread 2" }).element() as HTMLElement).focus();
    await userEvent.keyboard("n");
    expect(startBoardThread).toHaveBeenCalledOnce();
  });

  it("opens one, not upstream's project picker, with the new-thread shortcut", async () => {
    await page.viewport(1280, 800);
    using _started = started();
    using _bindings = useKeybindings([{ key: "ctrl+n", command: "chat.new" }]);
    await using screen = await renderFrame("/");
    blurFocus();
    press({ key: "n", code: "KeyN", ctrlKey: true });
    expect(startBoardThread).toHaveBeenCalledExactlyOnceWith(screen.router);
  });

  it("leaves the new-thread shortcut to the terminal's binding on it, Settings and the palette", async () => {
    await page.viewport(1280, 800);
    using _started = started();
    using _bindings = useKeybindings([
      { key: "ctrl+n", command: "chat.new" },
      { key: "ctrl+n", command: "terminal.new", when: "terminalOpen" },
    ]);
    const terminals = useTerminalUiStateStore.getState();
    terminals.setTerminalOpen(THREAD_REF, true);
    using _terminal = {
      [Symbol.dispose]: () => useTerminalUiStateStore.getState().setTerminalOpen(THREAD_REF, false),
    };
    await using screen = await renderFrame(THREAD_PATH);
    blurFocus();
    press({ key: "n", code: "KeyN", ctrlKey: true });
    expect(startBoardThread).not.toHaveBeenCalled();

    useTerminalUiStateStore.getState().setTerminalOpen(THREAD_REF, false);
    {
      using _palette = openPalettePopup();
      press({ key: "n", code: "KeyN", ctrlKey: true });
    }
    expect(startBoardThread).not.toHaveBeenCalled();
    await screen.router.navigate({ to: "/settings/general" });
    await vi.waitFor(() => expect(board().hasAttribute("inert")).toBe(true));
    blurFocus();
    press({ key: "n", code: "KeyN", ctrlKey: true });
    expect(startBoardThread).not.toHaveBeenCalled();
  });

  it("leaves N to Settings, the palette and popups", async () => {
    await page.viewport(1280, 800);
    using _started = started();
    await using screen = await renderFrame("/settings/general");
    blurFocus();
    press({ key: "n", code: "KeyN" });
    await screen.router.navigate({
      to: "/$environmentId/$threadId",
      params: { environmentId: "environment-1", threadId: "thread-1" },
    });
    await vi.waitFor(() => expect(screen.pathname()).toBe(THREAD_PATH));
    {
      using _palette = openPalettePopup();
      press({ key: "n", code: "KeyN" });
    }
    (screen.getByRole("menu", { name: "Open menu" }).element() as HTMLElement).focus();
    press({ key: "n", code: "KeyN" });
    expect(startBoardThread).not.toHaveBeenCalled();
  });
});

/**
 * Upstream's Esc on Pull requests (AppSidebarLayout's registerPullRequestsEscapeCommand, not
 * exported) as it runs beside the board: an observer that goes back in history when no scope
 * consumed the key.
 */
function registerUpstreamPullRequestsEscape(router: AnyRouter): Disposable {
  const dispose = registerCommands(
    {},
    {
      observe: (event, consumed) => {
        if (consumed || event.repeat || event.isComposing || event.key !== "Escape") return;
        if (router.state.location.pathname !== "/pull-requests") return;
        event.preventDefault();
        router.history.back();
      },
    },
  );
  return { [Symbol.dispose]: dispose };
}
