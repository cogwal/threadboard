// The swimlane's + and the scroll offset depend on real styles.
import "~/index.css";

import {
  EnvironmentId,
  ProjectId,
  ThreadId,
  type ResolvedKeybindingsConfig,
} from "@t3tools/contracts";
import { compileResolvedKeybindingsConfig } from "@t3tools/shared/keybindings";
import type { Atom } from "effect/reactivity";
import type { ReactNode } from "react";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import type { BoardCard, BoardLane } from "./threadBoard.logic";

const board = vi.hoisted(() => ({ cards: [] as BoardCard[] }));
const newThread = vi.hoisted(() => vi.fn());

// Cards and projects come from the shells; these tests hand the board its cards directly.
vi.mock(import("./useBoardCards"), () => ({
  useBoardThreads: () => ({ cards: board.cards, snoozed: [], settled: [] }),
}));
vi.mock(import("../../hooks/useSidebarProjectGroups"), () => ({
  useSidebarProjectGroups: (() =>
    ["alpha", "beta"].map((project) => ({
      projectKey: project,
      displayName: project[0]!.toUpperCase() + project.slice(1),
      environmentId: "env",
      id: project,
      memberProjectRefs: [projectRef(project)],
    }))) as never,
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
vi.mock(import("./ThreadBoardCardActions"), () => ({
  ThreadBoardCardActions: ((props: { children?: ReactNode }) => props.children ?? null) as never,
}));
vi.mock(import("./ThreadBoardShelves"), () => ({
  ThreadBoardShelves: (() => null) as never,
  ThreadBoardMenu: (() => null) as never,
}));
vi.mock(import("./ThreadBoardUtilities"), () => ({
  ThreadBoardUtilities: (() => null) as never,
  ThreadBoardUpdatePill: (() => null) as never,
}));

import { ThreadBoardPage } from "./ThreadBoardPage";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { useRightPanelStore } from "../../rightPanelStore";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useBoardLevels } from "./boardLevels";
import { markArriving } from "./boardStage";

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

    // The + shows on hover or focus.
    const plus = screen.getByRole("button", { name: "New thread in Beta" });
    expect(getComputedStyle(plus.element().parentElement!).opacity).toBe("0");
    await userEvent.hover(screen.getByRole("button", { name: /^Beta/ }));
    await vi.waitFor(() =>
      expect(getComputedStyle(plus.element().parentElement!).opacity).toBe("1"),
    );
    await userEvent.click(plus);
    expect(newThread).toHaveBeenLastCalledWith(projectRef("beta"));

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
});

function useKeybindings(rules: Parameters<typeof compileResolvedKeybindingsConfig>[0]): Disposable {
  // Writable here: the mock above replaces the derived atom with a plain one.
  const atom = primaryServerKeybindingsAtom as unknown as Atom.Writable<ResolvedKeybindingsConfig>;
  appAtomRegistry.set(atom, compileResolvedKeybindingsConfig(rules));
  return { [Symbol.dispose]: () => appAtomRegistry.set(atom, []) };
}
