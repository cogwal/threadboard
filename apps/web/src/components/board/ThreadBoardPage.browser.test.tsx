// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
// The swimlane's + and the scroll offset depend on real styles.
import "~/index.css";

import {
  EnvironmentId,
  ProjectId,
  ThreadId,
  type ResolvedKeybindingsConfig,
} from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { compileResolvedKeybindingsConfig } from "@t3tools/shared/keybindings";
import type { Atom } from "effect/reactivity";
import type { ReactNode } from "react";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { act, render } from "../../../test/render";
import type { BoardCard, BoardLane } from "./threadBoard.logic";

const board = vi.hoisted(() => ({
  cards: [] as BoardCard[],
  projects: ["alpha", "beta"] as string[],
  archived: [] as string[],
  /** The title of the thread that last had the stage, for the header's Resume chip. */
  resumeTitle: null as string | null,
}));
const openPalette = vi.hoisted(() => vi.fn());
const newThread = vi.hoisted(() => vi.fn());
const visitThread = vi.hoisted(() => vi.fn());
// A card calls its lane-change hook on every render, so this lists which cards rendered.
const renderedCards = vi.hoisted(() => [] as string[]);

// Cards and projects come from the shells; these tests hand the board its cards directly.
vi.mock(import("./useBoardCards"), () => ({
  useBoardThreads: () => ({ cards: board.cards, snoozed: [], settled: [] }),
}));
vi.mock(import("../../hooks/useSidebarProjectGroups"), () => ({
  useSidebarProjectGroups: (() =>
    board.projects.map((project) => ({
      projectKey: project,
      displayName: project[0]!.toUpperCase() + project.slice(1),
      environmentId: "env",
      id: project,
      memberProjectRefs: [projectRef(project)],
      memberProjects: [{ environmentId: "env", id: project, workspaceRoot: `/repo/${project}` }],
      archived: board.archived.includes(project),
      pinned: false,
    }))) as never,
}));
const updateProjectGroup = vi.hoisted(() => vi.fn());
vi.mock(import("../../hooks/useProjectGroupUpdate"), async (original) => ({
  ...(await original()),
  useProjectGroupUpdate: () => ({
    updateProjectGroup,
    canOrganizeProjectGroup: () => true,
  }),
}));
vi.mock(import("../../commandPaletteBus"), async (original) => ({
  ...(await original()),
  openCommandPalette: openPalette,
}));
// The keybindings the thread shortcuts and the dispatcher read, settable per test.
vi.mock(import("../../state/server"), async (original) => {
  const { Atom } = await import("effect/reactivity");
  return {
    ...(await original()),
    primaryServerKeybindingsAtom: Atom.make<ResolvedKeybindingsConfig>([]).pipe(
      Atom.keepAlive,
    ) as never,
  };
});
vi.mock(import("./useBoardProjectLabels"), () => ({ useBoardProjectLabels: () => new Map() }));
vi.mock(import("./useBoardNewThread"), () => ({ useBoardNewThread: () => newThread }));
vi.mock(import("../ProjectFavicon"), () => ({ ProjectFavicon: (() => null) as never }));
vi.mock(import("../../hooks/useThreadActions"), async (original) => ({
  ...(await original()),
  useAcknowledgeThreadWoke: (() => visitThread) as never,
}));
vi.mock(import("./ThreadBoardCardActions"), () => ({
  ThreadBoardCardActions: ((props: { children?: ReactNode }) => props.children ?? null) as never,
}));
vi.mock(import("./useLaneChangeAnimation"), async (original) => {
  const animation = await original();
  return {
    ...animation,
    useLaneChangeAnimation: (ref, key, lane) => {
      renderedCards.push(key);
      animation.useLaneChangeAnimation(ref, key, lane);
    },
  };
});
// The card menu is upstream's (ThreadBoardCardMenu.browser.test.tsx).
vi.mock(import("./ThreadBoardCardMenu"), () => ({ ThreadBoardCardMenu: () => null }));
vi.mock(import("./ThreadBoardShelves"), () => ({
  ThreadBoardShelves: (() => null) as never,
  ThreadBoardMenu: (() => null) as never,
}));
// The update pill's real list, empty as on the web with nothing to update.
vi.mock(import("./ThreadBoardUtilities"), async (original) => ({
  ...(await original()),
  ThreadBoardUtilities: (() => null) as never,
}));
vi.mock(import("../sidebar/SidebarUpdatePill"), () => ({
  SidebarUpdatePill: (() => null) as never,
}));
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useQuietThreadShell: (() =>
    board.resumeTitle === null ? null : { title: board.resumeTitle, archivedAt: null }) as never,
}));

import { ThreadBoardPage } from "./ThreadBoardPage";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { useRightPanelStore } from "../../rightPanelStore";
import { DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { registerModelPickerContent } from "../../modelPickerVisibility";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useBoardCardMenu } from "./boardCardMenu";
import { toastManager } from "../ui/toast";
import { useBoardLevels } from "./boardLevels";
import { markArriving, rememberStage } from "./boardStage";
import { BOARD_VIEW_KEY, readStoredBoardView, useBoardView } from "./boardViewStore";

function projectRef(project: string) {
  return { environmentId: EnvironmentId.make("env"), projectId: ProjectId.make(project) };
}

function card(id: string, project: string, lane: BoardLane, minute = 0): BoardCard {
  return {
    lane,
    status: "ready",
    activityAt: `2026-11-29T10:${String(minute).padStart(2, "0")}:00.000Z`,
    thread: {
      id: ThreadId.make(id),
      environmentId: EnvironmentId.make("env"),
      projectId: ProjectId.make(project),
      title: `Thread ${id}`,
      pullRequests: [],
      latestRun: null,
    } as never,
  };
}

// The board view lives in module state and storage; each test starts from an untouched device.
function freshBoardView(): Disposable {
  const reset = () => {
    localStorage.removeItem(BOARD_VIEW_KEY);
    useBoardView.setState(readStoredBoardView(), true);
  };
  reset();
  return { [Symbol.dispose]: reset };
}

const openButton = (id: string) => page.getByRole("button", { name: `Open Thread ${id}` });

const laneOf = (id: string) =>
  page
    .getByRole("button", { name: `Open Thread ${id}` })
    .element()
    .closest<HTMLElement>("[data-board-lane]")?.dataset.boardLane;

describe("ThreadBoardPage", () => {
  it("keeps the card on stage in the lane it was opened from until you leave it", async () => {
    await page.viewport(1440, 900);
    board.cards = [card("a", "alpha", "unread"), card("b", "alpha", "working")];
    await using screen = await render(
      <ThreadBoardPage placement="beside" stageCardKey="env:a" inert={false} />,
    );
    expect(laneOf("a")).toBe("unread");

    // Opening it marks it read: its real lane is Done now, but it stays put while on stage.
    board.cards = [card("a", "alpha", "done"), card("b", "alpha", "working")];
    await screen.rerender(
      <ThreadBoardPage placement="beside" stageCardKey="env:a" inert={false} />,
    );
    expect(laneOf("a")).toBe("unread");

    await screen.rerender(<ThreadBoardPage placement="full" stageCardKey={null} inert={false} />);
    expect(laneOf("a")).toBe("done");
  });

  it("moves an Unread card on stage to Working when you prompt it", async () => {
    await page.viewport(1440, 900);
    const rest = [card("b", "alpha", "working"), card("c", "alpha", "unread")];
    board.cards = [card("a", "alpha", "unread"), ...rest];
    await using screen = await render(
      <ThreadBoardPage placement="beside" stageCardKey="env:a" inert={false} />,
    );
    for (const [lane, shown] of [
      ["done", "unread"],
      ["working", "working"],
    ] as const) {
      board.cards = [card("a", "alpha", lane), ...rest];
      await screen.rerender(
        <ThreadBoardPage placement="beside" stageCardKey="env:a" inert={false} />,
      );
      expect(laneOf("a")).toBe(shown);
    }
  });

  it("re-renders only the card that changed", async () => {
    await page.viewport(1440, 900);
    // "a" is newest, so it keeps the board's tab stop while "b" moves.
    const a = card("a", "alpha", "unread", 1);
    const b = card("b", "alpha", "unread");
    const c = card("c", "beta", "done");
    board.cards = [a, b, c];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    renderedCards.length = 0;
    // Another render of the board with nothing new, then one thread's change.
    await screen.rerender(<ThreadBoardPage placement="full" stageCardKey={null} inert={false} />);
    expect(renderedCards).toEqual([]);
    board.cards = [a, { ...b, lane: "done" }, c];
    await screen.rerender(<ThreadBoardPage placement="full" stageCardKey={null} inert={false} />);
    expect(laneOf("b")).toBe("done");
    expect(new Set(renderedCards)).toEqual(new Set(["env:b"]));
  });

  it("measures leaving cards before any of them is removed", async () => {
    await page.viewport(1440, 900);
    board.cards = ["a", "b", "c", "d"].map((id) => card(id, "alpha", "unread"));
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    // Measuring a card after its neighbours are gone lays the page out once per removed card.
    const measure = Element.prototype.getBoundingClientRect;
    const onBoard: number[] = [];
    using _spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this.tagName === "ARTICLE") {
        onBoard.push(document.querySelectorAll("article").length);
      }
      return measure.call(this);
    });
    await userEvent.fill(
      screen.getByRole("searchbox", { name: "Search threads on the board" }),
      "Thread a",
    );
    expect(document.querySelectorAll("article")).toHaveLength(1);
    expect(onBoard.length).toBeGreaterThan(0);
    expect(new Set(onBoard)).toEqual(new Set([4]));
  });

  it("gives the Resume chip the header's free space before cutting its title off", async () => {
    await page.viewport(1000, 800);
    board.cards = [card("a", "alpha", "unread")];
    board.resumeTitle = "Fix flaky reconciliation test";
    using _resume = { [Symbol.dispose]: () => void (board.resumeTitle = null) };
    rememberStage({
      kind: "server",
      threadRef: scopeThreadRef(EnvironmentId.make("env"), ThreadId.make("a")),
    });
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const title = screen
      .getByRole("button", { name: "Resume Fix flaky reconciliation test" })
      .element()
      .querySelector("span")!;
    expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
  });

  it("gives the board one tab stop, on the card on stage", async () => {
    await page.viewport(1440, 900);
    board.cards = [card("a", "alpha", "unread"), card("b", "alpha", "unread")];
    await using _screen = await render(
      <ThreadBoardPage placement="full" stageCardKey="env:b" inert={false} />,
    );
    const stops = [...document.querySelectorAll<HTMLElement>("[data-board-card]")].filter(
      (element) => element.tabIndex === 0,
    );
    expect(stops.map((element) => element.dataset.boardCard)).toEqual(["env:b"]);
  });

  it("beside the stage, folds lanes to icons and leaves rows without open cards as headers", async () => {
    await page.viewport(1440, 900);
    board.cards = [
      card("a", "alpha", "unread"),
      card("c", "alpha", "working"),
      card("b", "beta", "done"),
    ];
    await using screen = await render(
      <ThreadBoardPage placement="beside" stageCardKey={null} inert={false} />,
    );
    // Two lanes fit at 1440px: Unread and Working open, Needs you and Done fold.
    const doneHead = screen.getByRole("button", { name: "Show Done (1)" });
    expect(doneHead.element().querySelector("svg")).not.toBeNull();
    expect(laneOf("a")).toBe("unread");
    expect(page.getByRole("button", { name: "Open Thread b" }).query()).toBeNull();
    expect(screen.getByRole("button", { name: /^Beta/ }).query()).not.toBeNull();
  });

  it("beside the stage, resizes from its edge, folding lanes to fit, and double-click resets it", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    board.cards = [card("a", "alpha", "unread"), card("c", "alpha", "working")];
    await using screen = await render(
      <ThreadBoardPage placement="beside" stageCardKey={null} inert={false} />,
    );
    const handle = screen.getByRole("separator", { name: "Resize the board" }).element();
    const boardSection = handle.parentElement!;
    const widthOf = () => boardSection.getBoundingClientRect().width;
    expect(widthOf()).toBe(576);
    const slimLanes = () => screen.container.querySelectorAll('button[aria-label^="Show "]').length;
    const slimAtShare = slimLanes();
    // Synthetic drag events have no active browser pointer to capture.
    using _capture = vi.spyOn(handle, "setPointerCapture").mockImplementation(() => {});
    const pointer = { bubbles: true, pointerId: 1, button: 0 };
    await act(() => {
      handle.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 576 }));
      handle.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 776 }));
    });
    expect(widthOf()).toBe(776);
    expect(useBoardView.getState().besideWidth).toBe(776);
    // Two more lanes fit.
    expect(slimLanes()).toBe(slimAtShare - 2);

    // The stage keeps its room however far the edge goes.
    await act(() => {
      handle.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, clientX: 776 }));
      handle.dispatchEvent(new PointerEvent("pointerup", { ...pointer, clientX: 1400 }));
    });
    expect(widthOf()).toBe(960);

    await act(() => handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    expect(useBoardView.getState().besideWidth).toBeUndefined();
    expect(widthOf()).toBe(576);
    expect(slimLanes()).toBe(slimAtShare);
  });

  it("over the work, takes keyboard focus on the card on stage, and closes from its header", async () => {
    await page.viewport(1440, 900);
    useBoardLevels.setState({ flyoutOpen: true });
    using _reset = { [Symbol.dispose]: () => useBoardLevels.setState({ flyoutOpen: false }) };
    board.cards = [card("a", "alpha", "unread"), card("b", "alpha", "working")];
    await using screen = await render(
      <ThreadBoardPage placement="flyout" strip stageCardKey="env:b" inert={false} />,
    );
    expect((document.activeElement as HTMLElement | null)?.dataset.boardCard).toBe("env:b");
    // About 70% of the window: three lanes fit at 1440px.
    const laneHeads = screen.container.querySelector<HTMLElement>("[data-board-scroll] .sticky");
    expect(laneHeads!.style.gridTemplateColumns.match(/minmax/g)).toHaveLength(3);

    await userEvent.click(screen.getByRole("button", { name: "Close the board (Esc)" }));
    expect(useBoardLevels.getState().flyoutOpen).toBe(false);
  });

  it("closes the flyout when a card is opened from it", async () => {
    await page.viewport(1440, 900);
    useBoardLevels.setState({ flyoutOpen: true });
    using _reset = { [Symbol.dispose]: () => useBoardLevels.setState({ flyoutOpen: false }) };
    board.cards = [card("a", "alpha", "unread")];
    await using screen = await render(
      <ThreadBoardPage placement="flyout" stageCardKey={null} inert={false} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open Thread a" }));
    expect(useBoardLevels.getState().flyoutOpen).toBe(false);
  });

  it("marks the folded lane cell that holds the card on stage, keeping Needs you open", async () => {
    await page.viewport(1100, 900);
    board.cards = [card("waiting", "alpha", "needs"), card("open", "alpha", "done")];
    await using screen = await render(
      <ThreadBoardPage placement="beside" stageCardKey="env:open" inert={false} />,
    );
    expect(page.getByRole("button", { name: "Open Thread waiting" }).query()).not.toBeNull();
    const held = screen.container.querySelectorAll<HTMLElement>("[data-holds-stage-card]");
    expect([...held].map((cell) => cell.getAttribute("aria-label"))).toEqual(["Show Done (1)"]);
  });

  it("makes the tab stop card where focus lands, and refocuses the card you left", async () => {
    await page.viewport(1440, 900);
    board.cards = [card("a", "alpha", "unread"), card("b", "alpha", "unread")];
    await using screen = await render(
      <ThreadBoardPage placement="beside" stageCardKey="env:b" inert={false} />,
    );
    const defaults = document.querySelectorAll<HTMLElement>("[data-workspace-focus-default]");
    expect([...defaults].map((element) => element.dataset.boardCard)).toEqual(["env:b"]);

    (document.activeElement as HTMLElement | null)?.blur();
    await screen.rerender(<ThreadBoardPage placement="full" stageCardKey={null} inert={false} />);
    expect((document.activeElement as HTMLElement | null)?.dataset.boardCard).toBe("env:b");
  });

  it("over the work, is a modal dialog that focuses the card on stage over the last focused", async () => {
    await page.viewport(1440, 900);
    board.cards = [card("a", "alpha", "unread"), card("b", "alpha", "unread")];
    await using screen = await render(
      <ThreadBoardPage placement="beside" stageCardKey="env:a" inert={false} />,
    );
    (page.getByRole("button", { name: "Open Thread b" }).element() as HTMLElement).focus();
    useBoardLevels.setState({ flyoutOpen: true });
    using _reset = { [Symbol.dispose]: () => useBoardLevels.setState({ flyoutOpen: false }) };
    await screen.rerender(
      <ThreadBoardPage placement="flyout" stageCardKey="env:a" inert={false} />,
    );
    expect((document.activeElement as HTMLElement | null)?.dataset.boardCard).toBe("env:a");
    const dialog = page.getByRole("dialog", { name: "Board" }).element();
    expect(dialog.getAttribute("aria-modal")).toBe("true");
  });

  it("starts a new thread from its header, and in a swimlane's project from its +", async () => {
    await page.viewport(1440, 900);
    newThread.mockClear();
    board.cards = [card("a", "alpha", "unread"), card("b", "beta", "done")];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "New thread", exact: true }));
    expect(newThread).toHaveBeenLastCalledWith();

    // The + is always visible, muted until its header is hovered.
    const plus = screen.getByRole("button", { name: "New thread in Beta" });
    expect(getComputedStyle(plus.element().parentElement!).opacity).toBe("0.5");
    await userEvent.hover(screen.getByRole("button", { name: /^Beta/ }));
    await vi.waitFor(() =>
      expect(getComputedStyle(plus.element().parentElement!).opacity).toBe("1"),
    );
    await userEvent.click(plus);
    expect(newThread).toHaveBeenLastCalledWith(expect.objectContaining({ projectKey: "beta" }));

    await screen.rerender(
      <ThreadBoardPage placement="beside" stageCardKey="env:a" inert={false} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "New thread", exact: true }));
    expect(newThread).toHaveBeenLastCalledWith();
  });

  it("walks next, previous and jump-to-thread in attention order across projects", async () => {
    await page.viewport(1440, 900);
    using _bindings = useKeybindings([
      { key: "ctrl+j", command: "thread.next" },
      { key: "ctrl+k", command: "thread.previous" },
      { key: "ctrl+3", command: "thread.jump.3" },
    ]);
    board.cards = [
      card("alpha-done", "alpha", "done", 1),
      card("alpha-needs", "alpha", "needs", 5),
      card("alpha-unread", "alpha", "unread", 3),
      card("alpha-working", "alpha", "working", 4),
      card("beta-needs", "beta", "needs", 2),
      card("beta-unread", "beta", "unread", 6),
      card("beta-done", "beta", "done", 7),
    ];
    // Needs you oldest first, then Unread, Working and Done newest first.
    const order = [
      "beta-needs",
      "alpha-needs",
      "beta-unread",
      "alpha-unread",
      "alpha-working",
      "beta-done",
      "alpha-done",
    ];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const shown = () => screen.router!.history.location.pathname;
    const onStage = async (id: string) => {
      await vi.waitFor(() => expect(shown()).toBe(`/env/${id}`));
      await screen.rerender(
        <ThreadBoardPage placement="beside" stageCardKey={`env:${id}`} inert={false} />,
      );
    };

    // From the board, next starts at the top.
    await userEvent.keyboard("{Control>}j{/Control}");
    await onStage(order[0]!);
    await userEvent.keyboard("{Control>}j{/Control}");
    await onStage(order[1]!);
    await userEvent.keyboard("{Control>}k{/Control}");
    await onStage(order[0]!);
    await userEvent.keyboard("{Control>}3{/Control}");
    await onStage(order[2]!);
    // At the end, next stays put.
    await screen.rerender(
      <ThreadBoardPage placement="beside" stageCardKey={`env:${order.at(-1)}`} inert={false} />,
    );
    await userEvent.keyboard("{Control>}j{/Control}");
    expect(shown()).toBe(`/env/${order[2]}`);
  });

  it("leaves held, palette and model picker thread shortcuts alone, and lets go on unmount", async () => {
    await page.viewport(1440, 900);
    using _bindings = useKeybindings([{ key: "ctrl+j", command: "thread.next" }]);
    board.cards = [card("a", "alpha", "needs", 1), card("b", "alpha", "needs", 2)];
    const screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const shown = () => screen.router!.history.location.pathname;
    const next = (init: KeyboardEventInit = {}) =>
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "j",
          code: "KeyJ",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
          ...init,
        }),
      );
    next({ repeat: true });
    {
      using _palette = inject("<div data-command-palette></div>");
      next();
    }
    {
      const unregister = registerModelPickerContent();
      using _picker = { [Symbol.dispose]: unregister };
      next();
    }
    expect(shown()).toBe("/");
    next();
    await vi.waitFor(() => expect(shown()).toBe("/env/a"));

    await screen.unmount();
    await screen.router!.navigate({ to: "/" });
    next();
    expect(shown()).toBe("/");
    await screen[Symbol.asyncDispose]();
  });

  it("walks only the board you see: search, the project filter and collapsed swimlanes leave threads out", async () => {
    await page.viewport(1440, 900);
    using _bindings = useKeybindings([{ key: "ctrl+j", command: "thread.next" }]);
    board.cards = [
      card("alpha-1", "alpha", "needs", 1),
      card("beta-1", "beta", "needs", 2),
      card("alpha-2", "alpha", "needs", 3),
    ];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const shown = () => screen.router!.history.location.pathname;
    await userEvent.click(screen.getByRole("button", { name: /^Alpha/ }));
    blurAll();
    await userEvent.keyboard("{Control>}j{/Control}");
    await vi.waitFor(() => expect(shown()).toBe("/env/beta-1"));
    await userEvent.click(screen.getByRole("button", { name: /^Alpha/ }));

    await userEvent.type(
      screen.getByRole("searchbox", { name: "Search threads on the board" }),
      "alpha-2",
    );
    blurAll();
    await screen.rerender(
      <ThreadBoardPage placement="beside" stageCardKey="env:beta-1" inert={false} />,
    );
    await userEvent.keyboard("{Control>}j{/Control}");
    await vi.waitFor(() => expect(shown()).toBe("/env/alpha-2"));
  });

  it("walks only the projects the filter shows", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    useBoardView.setState({ projectFilter: ["beta"] });
    using _bindings = useKeybindings([{ key: "ctrl+j", command: "thread.next" }]);
    board.cards = [card("alpha-1", "alpha", "needs", 1), card("beta-1", "beta", "needs", 2)];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    await userEvent.keyboard("{Control>}j{/Control}");
    await vi.waitFor(() => expect(screen.router!.history.location.pathname).toBe("/env/beta-1"));
  });

  it("shows unsent drafts as dashed cards below the requests in Needs you, opens them on the stage and discards them", async () => {
    await page.viewport(1440, 900);
    using _drafts = freshDrafts();
    const store = useComposerDraftStore.getState();
    const alphaDraft = DraftId.make("draft-alpha");
    const betaDraft = DraftId.make("draft-beta");
    store.setProjectDraftThreadId(projectRef("alpha"), alphaDraft);
    store.setPrompt(alphaDraft, "Fix the login bug\nand its test");
    store.setProjectDraftThreadId(projectRef("beta"), betaDraft);
    store.setPrompt(betaDraft, "Rename the beta flag");
    // An empty draft is not a card.
    store.setProjectDraftThreadId(projectRef("alpha"), DraftId.make("draft-empty"));
    // A request older and one newer than the draft: both stay above it.
    board.cards = [
      card("a", "alpha", "done"),
      card("old", "alpha", "needs", 0),
      card("new", "alpha", "needs", 59),
    ];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const alphaCard = screen.getByRole("button", { name: "Open draft Fix the login bug" });
    await expect.element(alphaCard).toBeVisible();
    const lane = alphaCard.element().closest<HTMLElement>("[data-board-lane]");
    expect(lane?.dataset.boardLane).toBe("needs");
    expect(
      Array.from(lane?.querySelectorAll<HTMLElement>("[data-board-card]") ?? []).map(
        (element) => element.dataset.boardCard,
      ),
    ).toEqual([
      expect.stringContaining("old"),
      expect.stringContaining("new"),
      `draft:${alphaDraft}`,
    ]);
    expect(page.getByRole("button", { name: /^Open draft / }).elements()).toHaveLength(2);

    // Moving a draft into a project that has one keeps both.
    store.setLogicalProjectDraftThreadId("beta", projectRef("beta"), alphaDraft);
    await vi.waitFor(() =>
      expect(
        screen
          .getByRole("region", { name: "Beta" })
          .element()
          .querySelectorAll('[data-board-card^="draft:"]'),
      ).toHaveLength(2),
    );

    await userEvent.click(screen.getByRole("button", { name: "Open draft Rename the beta flag" }));
    expect(screen.router!.history.location.pathname).toBe("/draft/draft-beta");
    await screen.rerender(
      <ThreadBoardPage
        placement="beside"
        stageCardKey={null}
        stageDraftId="draft-beta"
        inert={false}
      />,
    );
    await expect
      .element(screen.getByRole("button", { name: "Open draft Rename the beta flag" }))
      .toHaveAttribute("aria-current", "page");

    const alphaArticle = page
      .getByRole("button", { name: "Open draft Fix the login bug" })
      .element()
      .closest("article")!;
    await userEvent.hover(page.elementLocator(alphaArticle));
    await userEvent.click(
      page.elementLocator(alphaArticle).getByRole("button", { name: "Discard draft" }),
    );
    await vi.waitFor(() =>
      expect(page.getByRole("button", { name: "Open draft Fix the login bug" }).query()).toBeNull(),
    );
  });

  it("filters draft cards with the projects, keeps the one on stage, and hides them while searching", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    using _drafts = freshDrafts();
    const store = useComposerDraftStore.getState();
    for (const project of ["alpha", "beta"]) {
      const draftId = DraftId.make(`draft-${project}`);
      store.setProjectDraftThreadId(projectRef(project), draftId);
      store.setPrompt(draftId, `Draft in ${project}`);
    }
    useBoardView.setState({ projectFilter: ["alpha"] });
    board.cards = [card("a", "alpha", "done")];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const draftCard = (project: string) =>
      page.getByRole("button", { name: `Open draft Draft in ${project}` });
    await expect.element(draftCard("alpha")).toBeVisible();
    expect(draftCard("beta").query()).toBeNull();

    await screen.rerender(
      <ThreadBoardPage
        placement="full"
        stageCardKey={null}
        stageDraftId="draft-beta"
        inert={false}
      />,
    );
    await expect.element(draftCard("beta")).toBeVisible();

    await userEvent.type(
      screen.getByRole("searchbox", { name: "Search threads on the board" }),
      "draft",
    );
    await vi.waitFor(() => expect(draftCard("alpha").query()).toBeNull());
  });

  it("comes back to the card you left on a narrow window, even when it moved but the lanes did not", async () => {
    await page.viewport(800, 600);
    // Opened from the full board: on a narrow window it is on stage only while the board hides.
    board.cards = [
      card("left", "alpha", "done", 30),
      ...Array.from({ length: 24 }, (_, index) => card(`d${index}`, "alpha", "done", index + 1)),
    ];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const scroller = screen.container.querySelector<HTMLElement>("[data-board-scroll]")!;
    const inView = (key: string) => {
      const box = screen.container
        .querySelector<HTMLElement>(`[data-board-card="${key}"]`)!
        .getBoundingClientRect();
      const frame = scroller.getBoundingClientRect();
      return box.top >= frame.top && box.bottom <= frame.bottom;
    };
    expect(inView("env:left")).toBe(true);
    await screen.rerender(
      <ThreadBoardPage placement="hidden" stageCardKey="env:left" inert={false} />,
    );
    // Meanwhile newer threads finish: it drops to the bottom of Done, the lanes shown stay.
    board.cards = board.cards.map((entry) =>
      entry.thread.id === "left" ? card("left", "alpha", "done", 0) : entry,
    );
    await screen.rerender(
      <ThreadBoardPage placement="hidden" stageCardKey="env:left" inert={false} />,
    );
    await screen.rerender(<ThreadBoardPage placement="full" stageCardKey={null} inert={false} />);
    expect(inView("env:left")).toBe(true);
  });

  it("comes back where the full board was scrolled after a narrow window's stage, ringing a new card", async () => {
    await page.viewport(800, 600);
    board.cards = Array.from({ length: 24 }, (_, index) =>
      card(`t${index}`, index % 2 ? "alpha" : "beta", "done", index),
    );
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const scroller = screen.container.querySelector<HTMLElement>("[data-board-scroll]")!;
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight + 400);
    scroller.scrollTop = 400;
    scroller.dispatchEvent(new Event("scroll"));
    // A card in view at that offset goes on the stage; the board hides.
    const inView = [...scroller.querySelectorAll<HTMLElement>("[data-board-card]")].find(
      (element) => {
        const box = element.getBoundingClientRect();
        const frame = scroller.getBoundingClientRect();
        return box.top > frame.top + 60 && box.bottom < frame.bottom;
      },
    )!;
    const key = inView.dataset.boardCard!;
    await screen.rerender(<ThreadBoardPage placement="hidden" stageCardKey={key} inert={false} />);
    // Meanwhile a thread starts waiting on you: the lanes shown change while the board is hidden.
    board.cards = [...board.cards, card("asking", "alpha", "needs", 0)];
    await screen.rerender(<ThreadBoardPage placement="full" stageCardKey={null} inert={false} />);
    expect(scroller.scrollTop).toBe(400);

    // A thread sent from a draft meanwhile rings, in view, once the board shows it.
    await screen.rerender(<ThreadBoardPage placement="hidden" stageCardKey={key} inert={false} />);
    board.cards = [...board.cards, card("sent", "alpha", "working", 59)];
    markArriving("env:sent");
    await screen.rerender(<ThreadBoardPage placement="full" stageCardKey={null} inert={false} />);
    const sent = screen.container
      .querySelector<HTMLElement>('[data-board-card="env:sent"]')!
      .closest("article")!;
    expect(sent.getAnimations().length).toBe(1);
  });

  it("folds to a strip that keeps the card on stage in the lane the board holds it in", async () => {
    await page.viewport(1440, 900);
    board.cards = [card("a", "alpha", "unread")];
    await using screen = await render(
      <ThreadBoardPage placement="hidden" strip stageCardKey="env:a" inert={false} />,
    );
    await expect.element(screen.getByRole("button", { name: "Unread: 1" })).toBeVisible();
    // Opening it marks it read: its real lane is Done, but board and strip keep it in Unread.
    board.cards = [card("a", "alpha", "done")];
    await screen.rerender(
      <ThreadBoardPage placement="hidden" strip stageCardKey="env:a" inert={false} />,
    );
    await expect.element(screen.getByRole("button", { name: "Unread: 1" })).toBeVisible();
    const mark = screen.container.querySelector<HTMLElement>("[data-strip-mark]");
    expect(mark?.getAttribute("aria-current")).toBe("page");
  });

  it("keeps the board folded when a thread opens from it: thread focus unless its tools are open", async () => {
    await page.viewport(1440, 900);
    useBoardLevels.setState({ threadFocus: false });
    using _reset = { [Symbol.dispose]: () => useBoardLevels.setState({ threadFocus: false }) };
    board.cards = [card("a", "alpha", "needs"), card("b", "alpha", "needs")];
    await using screen = await render(
      <ThreadBoardPage placement="hidden" strip stageCardKey={null} inert={false} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /^Thread a · / }));
    expect(useBoardLevels.getState().threadFocus).toBe(true);

    useBoardLevels.setState({ threadFocus: false });
    const panels = useRightPanelStore.getState().byThreadKey;
    useRightPanelStore.setState({
      byThreadKey: { ...panels, "env:b": { isOpen: true, activeSurfaceId: null, surfaces: [] } },
    });
    using _panel = { [Symbol.dispose]: () => useRightPanelStore.setState({ byThreadKey: panels }) };
    await userEvent.click(screen.getByRole("button", { name: /^Thread b · / }));
    expect(useBoardLevels.getState().threadFocus).toBe(false);
  });

  it("over the work, keeps Tab inside and gives focus back to its opener when it closes", async () => {
    await page.viewport(1440, 900);
    const opener = document.createElement("button");
    opener.textContent = "Opener";
    document.body.append(opener);
    using _opener = { [Symbol.dispose]: () => opener.remove() };
    opener.focus();
    board.cards = [card("a", "alpha", "unread")];
    await using screen = await render(
      <ThreadBoardPage placement="flyout" strip stageCardKey={null} inert={false} />,
    );
    const dialog = page.getByRole("dialog", { name: "Board" }).element() as HTMLElement;
    expect(dialog.contains(document.activeElement)).toBe(true);
    const stops = [
      ...dialog.querySelectorAll<HTMLElement>(
        'button, input, a[href], [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
    stops.at(-1)!.focus();
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(stops[0]);

    await screen.rerender(
      <ThreadBoardPage placement="hidden" strip stageCardKey={null} inert={false} />,
    );
    expect(document.activeElement).toBe(opener);
  });

  it("keeps a woken card on top while on stage, after opening cleared its chip", async () => {
    await page.viewport(1440, 900);
    visitThread.mockClear();
    using _view = freshBoardView();
    const woken = { ...card("woken", "alpha", "done"), wokeAt: "2026-11-29T11:00:00.000Z" };
    const newer = { ...card("newer", "alpha", "done"), activityAt: "2026-11-29T12:00:00.000Z" };
    board.cards = [newer, woken];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const order = () =>
      [...screen.container.querySelectorAll<HTMLElement>("[data-board-card]")].map(
        (element) => element.dataset.boardCard,
      );
    expect(order()).toEqual(["env:woken", "env:newer"]);
    await expect.element(screen.getByText("Woke")).toBeVisible();

    expect(visitThread).not.toHaveBeenCalled();
    await screen.rerender(
      <ThreadBoardPage placement="beside" stageCardKey="env:woken" inert={false} />,
    );
    // Opening records the wake as seen, so the card is no longer woken.
    expect(visitThread).toHaveBeenCalledExactlyOnceWith(
      { environmentId: "env", threadId: "woken" },
      "2026-11-29T11:00:00.000Z",
    );
    board.cards = [newer, { ...woken, wokeAt: null }];
    await screen.rerender(
      <ThreadBoardPage placement="beside" stageCardKey="env:woken" inert={false} />,
    );
    expect(order()).toEqual(["env:woken", "env:newer"]);
    expect(screen.getByText("Woke").query()).toBeNull();

    // Once per wake, so a later "Mark unread" on the open thread is not undone.
    board.cards = [newer, woken];
    await screen.rerender(
      <ThreadBoardPage placement="beside" stageCardKey="env:woken" inert={false} />,
    );
    expect(visitThread).toHaveBeenCalledOnce();
    board.cards = [newer, { ...woken, wokeAt: null }];

    await screen.rerender(<ThreadBoardPage placement="full" stageCardKey={null} inert={false} />);
    expect(order()).toEqual(["env:newer", "env:woken"]);
  });

  it("narrows the board to the picked projects, says so, and clears with one click", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    board.cards = [card("a", "alpha", "working"), card("b", "beta", "needs")];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Filter projects" }));
    await userEvent.click(page.getByRole("menuitemcheckbox", { name: "Alpha" }));
    await userEvent.keyboard("{Escape}");

    await expect.element(screen.getByText("Showing Alpha")).toBeVisible();
    // What the filter hides and waits on you stays announced.
    await expect.element(screen.getByText("1 needs you elsewhere")).toBeVisible();
    expect(openButton("b").query()).toBeNull();
    const laneHeads = screen.container.querySelector("[data-board-scroll] .sticky");
    expect(laneHeads!.textContent).toBe("Needs you0Working1Unread0Done0");
    expect(readStoredBoardView().projectFilter).toEqual(["alpha"]);

    await userEvent.click(screen.getByRole("button", { name: "Show all projects" }));
    await expect.element(openButton("b")).toBeVisible();
    expect(screen.getByText("Showing Alpha").query()).toBeNull();
    expect(readStoredBoardView().projectFilter).toEqual([]);
  });

  it("filters neither the strip nor the card of the thread on stage", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    useBoardView.setState({ projectFilter: ["alpha"] });
    board.cards = [
      card("a", "alpha", "needs"),
      card("open", "beta", "needs"),
      card("other", "beta", "needs"),
    ];
    await using screen = await render(
      <ThreadBoardPage placement="beside" stageCardKey="env:open" inert={false} />,
    );
    await expect.element(openButton("open")).toBeVisible();
    expect(openButton("other").query()).toBeNull();

    await screen.rerender(
      <ThreadBoardPage placement="hidden" strip stageCardKey="env:open" inert={false} />,
    );
    expect(screen.container.querySelectorAll("[data-strip-mark]")).toHaveLength(3);
  });

  it("clears the filter from the count of threads that need you elsewhere", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    useBoardView.setState({ projectFilter: ["alpha"] });
    board.cards = [card("a", "alpha", "working"), card("b", "beta", "needs")];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "1 needs you elsewhere" }));
    await expect.element(openButton("b")).toBeVisible();
    expect(readStoredBoardView().projectFilter).toEqual([]);
    expect(screen.getByText("Showing Alpha").query()).toBeNull();
  });

  it("moves the card on stage into Needs you as soon as it waits on you, and back once answered", async () => {
    await page.viewport(1440, 900);
    board.cards = [card("a", "alpha", "working"), card("b", "alpha", "working")];
    await using screen = await render(
      <ThreadBoardPage placement="beside" stageCardKey="env:a" inert={false} />,
    );
    expect(laneOf("a")).toBe("working");

    // An approval arrives: the card moves, and the Needs-you count includes it.
    board.cards = [card("a", "alpha", "needs"), card("b", "alpha", "working")];
    await screen.rerender(
      <ThreadBoardPage placement="beside" stageCardKey="env:a" inert={false} />,
    );
    expect(laneOf("a")).toBe("needs");
    const laneHeads = screen.container.querySelector("[data-board-scroll] .sticky");
    expect(laneHeads!.textContent).toContain("Needs you1");

    // Answered from the stage: the agent resumes, so the card is in Working again.
    board.cards = [card("a", "alpha", "working"), card("b", "alpha", "working")];
    await screen.rerender(
      <ThreadBoardPage placement="beside" stageCardKey="env:a" inert={false} />,
    );
    expect(laneOf("a")).toBe("working");
  });

  it("takes the narrow header on a full board below 1024px, with every control in reach", async () => {
    await page.viewport(900, 800);
    board.cards = [card("a", "alpha", "working")];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const search = screen.getByRole("searchbox", { name: "Search threads on the board" });
    await expect.element(search).toHaveAttribute("placeholder", "Search");
    await expect.element(screen.getByRole("button", { name: "Filter projects" })).toBeVisible();
    expect(screen.getByText("Projects").query()).toBeNull();

    await page.viewport(1024, 800);
    await expect.element(search).toHaveAttribute("placeholder", "Search threads");
    await expect.element(screen.getByText("Projects")).toBeVisible();
  });

  it("offers to add a project when there is none to work in", async () => {
    await page.viewport(1440, 900);
    openPalette.mockClear();
    board.cards = [];
    board.projects = [];
    using _projects = { [Symbol.dispose]: () => void (board.projects = ["alpha", "beta"]) };
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    await expect
      .element(screen.getByText("Add a project to start your first thread."))
      .toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Add project" }));
    expect(openPalette).toHaveBeenCalledExactlyOnceWith({ open: "add-project" });
  });

  it("lists open projects with nothing on the board as thin rows to start a thread in", async () => {
    await page.viewport(1440, 900);
    newThread.mockClear();
    board.cards = [card("a", "alpha", "done")];
    board.projects = ["alpha", "beta", "gamma"];
    board.archived = ["gamma"];
    using _projects = {
      [Symbol.dispose]: () => {
        board.projects = ["alpha", "beta"];
        board.archived = [];
      },
    };
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    const idle = () =>
      Array.from(document.querySelectorAll("[data-board-idle-project]")).map((row) =>
        row.getAttribute("aria-label"),
      );
    // Beta has no threads; an archived project is not an open one.
    await vi.waitFor(() => expect(idle()).toEqual(["Beta"]));
    await userEvent.click(screen.getByRole("button", { name: "New thread in Beta" }));
    expect(newThread).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ projectKey: "beta" }),
    );

    // Searching is about threads: the rows step aside.
    await userEvent.fill(screen.getByRole("searchbox"), "Thread a");
    await vi.waitFor(() => expect(idle()).toEqual([]));
  });

  it("archives a project from its swimlane with Undo, and marks and unarchives an archived one", async () => {
    await page.viewport(1440, 900);
    updateProjectGroup.mockReset();
    updateProjectGroup.mockResolvedValue({ _tag: "Success", value: undefined });
    const toasts = vi.spyOn(toastManager, "add");
    using _toasts = { [Symbol.dispose]: () => toasts.mockRestore() };
    board.cards = [card("a", "alpha", "done"), card("b", "beta", "done")];
    board.archived = ["beta"];
    using _archived = { [Symbol.dispose]: () => void (board.archived = []) };
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Project actions for Alpha" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Archive project" }));
    await vi.waitFor(() =>
      expect(updateProjectGroup).toHaveBeenCalledWith(
        [expect.objectContaining({ id: "alpha" })],
        { archived: true },
        "Failed to archive project",
      ),
    );
    await vi.waitFor(() => expect(toasts).toHaveBeenCalled());
    const undo = toasts.mock.calls.at(-1)![0].actionProps as { onClick: () => void };
    undo.onClick();
    await vi.waitFor(() =>
      expect(updateProjectGroup).toHaveBeenLastCalledWith(
        [expect.objectContaining({ id: "alpha" })],
        { archived: false },
        "Failed to unarchive project",
      ),
    );

    // An archived project with threads keeps its swimlane, says so, and offers the way back.
    const beta = screen.getByRole("region", { name: "Beta" });
    await expect.element(beta.getByText("Archived")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Project actions for Beta" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Unarchive project" }));
    await vi.waitFor(() =>
      expect(updateProjectGroup).toHaveBeenLastCalledWith(
        [expect.objectContaining({ id: "beta" })],
        { archived: false },
        "Failed to unarchive project",
      ),
    );
  });

  it("keeps swimlanes in place while you work on the board, and sorts them when you leave", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    const view = (placement: "beside" | "full") => (
      <div className="flex">
        <ThreadBoardPage placement={placement} stageCardKey={null} inert={false} />
        <button type="button">Elsewhere</button>
      </div>
    );
    const quiet = [card("a", "alpha", "working"), card("b", "beta", "working")];
    const betaWaits = [card("a", "alpha", "working"), card("b", "beta", "needs")];
    board.cards = quiet;
    await using screen = await render(view("beside"));
    const order = () =>
      [...screen.container.querySelectorAll("[data-board-scroll] section[aria-label]")].map(
        (swimlane) => swimlane.getAttribute("aria-label"),
      );
    const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
    expect(order()).toEqual(["Alpha", "Beta"]);

    // The pointer is over the board.
    await userEvent.hover(openButton("a"));
    board.cards = betaWaits;
    await screen.rerender(view("beside"));
    expect(order()).toEqual(["Alpha", "Beta"]);
    await userEvent.hover(elsewhere);
    await expect.poll(order).toEqual(["Beta", "Alpha"]);

    // A card has focus, also once it has left the board (settled, say).
    board.cards = quiet;
    await screen.rerender(view("beside"));
    expect(order()).toEqual(["Alpha", "Beta"]);
    (openButton("a").element() as HTMLElement).focus();
    board.cards = [card("c", "alpha", "working"), card("b", "beta", "needs")];
    await screen.rerender(view("beside"));
    expect(order()).toEqual(["Alpha", "Beta"]);
    (elsewhere.element() as HTMLElement).focus();
    await expect.poll(order).toEqual(["Beta", "Alpha"]);

    // The board changing level sorts them whatever you are doing.
    board.cards = quiet;
    await screen.rerender(view("beside"));
    await userEvent.hover(openButton("a"));
    board.cards = betaWaits;
    await screen.rerender(view("beside"));
    expect(order()).toEqual(["Alpha", "Beta"]);
    await screen.rerender(view("full"));
    expect(order()).toEqual(["Beta", "Alpha"]);
  });

  it("holds the swimlanes while a card's menu is open", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    using _menu = {
      [Symbol.dispose]: () => useBoardCardMenu.setState({ request: null, rename: null }),
    };
    useBoardCardMenu.setState({ request: { id: 1 } as never });
    board.cards = [card("a", "alpha", "working"), card("b", "beta", "working")];
    const view = () => <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />;
    await using screen = await render(view());
    const order = () =>
      [...screen.container.querySelectorAll("[data-board-scroll] section[aria-label]")].map(
        (swimlane) => swimlane.getAttribute("aria-label"),
      );
    board.cards = [card("a", "alpha", "working"), card("b", "beta", "needs")];
    await screen.rerender(view());
    expect(order()).toEqual(["Alpha", "Beta"]);
    useBoardCardMenu.setState({ request: null });
    await expect.poll(order).toEqual(["Beta", "Alpha"]);
  });

  it("shows everything when none of the stored projects exists", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    useBoardView.setState({ projectFilter: ["removed"] });
    board.cards = [card("a", "alpha", "working")];
    await using screen = await render(
      <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />,
    );
    await expect.element(openButton("a")).toBeVisible();
    expect(screen.container.querySelector("[data-board-filter-bar]")).toBeNull();
  });

  it("remembers a collapsed swimlane for the next visit", async () => {
    await page.viewport(1440, 900);
    using _view = freshBoardView();
    board.cards = [card("a", "alpha", "working"), card("b", "beta", "working")];
    const full = <ThreadBoardPage placement="full" stageCardKey={null} inert={false} />;
    const visit = await render(full);
    await userEvent.click(visit.getByRole("button", { name: /^Alpha/ }));
    expect(openButton("a").query()).toBeNull();
    await visit[Symbol.asyncDispose]();

    // The next visit reads the stored view afresh.
    useBoardView.setState(readStoredBoardView());
    await using screen = await render(full);
    const header = screen.getByRole("button", { name: /^Alpha/ });
    await expect.element(header).toHaveAttribute("aria-expanded", "false");
    expect(openButton("a").query()).toBeNull();
    await expect.element(openButton("b")).toBeVisible();

    await userEvent.click(header);
    await expect.element(openButton("a")).toBeVisible();
    expect(readStoredBoardView().collapsedProjects).toEqual([]);
  });

  it("falls back to the full board when the stored view is unreadable", async () => {
    using _view = freshBoardView();
    localStorage.setItem(BOARD_VIEW_KEY, "{not json");
    expect(readStoredBoardView()).toEqual({ projectFilter: [], collapsedProjects: [] });
  });
});

const blurAll = () => (document.activeElement as HTMLElement | null)?.blur();

/** Puts `html` in the page until disposed. */
function inject(html: string): Disposable {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  return { [Symbol.dispose]: () => host.remove() };
}

/** Starts with no drafts and restores the draft store after the test. */
function freshDrafts(): Disposable {
  const initial = useComposerDraftStore.getState();
  const saved = {
    draftsByThreadKey: initial.draftsByThreadKey,
    draftThreadsByThreadKey: initial.draftThreadsByThreadKey,
    logicalProjectDraftThreadKeyByLogicalProjectKey:
      initial.logicalProjectDraftThreadKeyByLogicalProjectKey,
  };
  useComposerDraftStore.setState({
    draftsByThreadKey: {},
    draftThreadsByThreadKey: {},
    logicalProjectDraftThreadKeyByLogicalProjectKey: {},
  });
  return { [Symbol.dispose]: () => useComposerDraftStore.setState(saved) };
}

function useKeybindings(rules: Parameters<typeof compileResolvedKeybindingsConfig>[0]): Disposable {
  // Writable here: the mock above replaces the derived atom with a plain one.
  const atom = primaryServerKeybindingsAtom as unknown as Atom.Writable<ResolvedKeybindingsConfig>;
  appAtomRegistry.set(atom, compileResolvedKeybindingsConfig(rules));
  return { [Symbol.dispose]: () => appAtomRegistry.set(atom, []) };
}
