import { userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { useBoardLevels } from "./boardLevels";
import type { BoardCard, BoardLane } from "./threadBoard.logic";

const startNewThread = vi.hoisted(() => vi.fn());

function card(id: string, lane: BoardLane, minute: number): BoardCard {
  return {
    thread: { environmentId: "environment-1", id, projectId: "project-1", title: `Thread ${id}` },
    status: lane === "needs" ? "approval" : lane === "working" ? "working" : "ready",
    lane,
    activityAt: `2026-11-29T10:${String(minute).padStart(2, "0")}:00.000Z`,
  } as never;
}

const cards = vi.hoisted(() => ({ current: [] as BoardCard[] }));

vi.mock(import("./useBoardCards"), () => ({
  useBoardThreads: () => ({ cards: cards.current, snoozed: [], settled: [] }),
}));
vi.mock(import("./useBoardProjectLabels"), () => ({
  useBoardProjectLabels: () => new Map(),
}));
vi.mock(import("./useBoardNewThread"), () => ({
  useBoardNewThread: () => startNewThread,
}));

import { ThreadBoardStrip } from "./ThreadBoardStrip";

describe("ThreadBoardStrip", () => {
  it("counts the lanes and lists the threads that want you, the open one marked", async () => {
    cards.current = [
      card("needs-new", "needs", 9),
      card("needs-old", "needs", 1),
      card("running", "working", 5),
      card("unread", "unread", 4),
      card("done", "done", 3),
    ];
    await using screen = await render(
      <ThreadBoardStrip stageCardKey="environment-1:needs-new" inert={false} />,
    );
    await expect.element(screen.getByRole("button", { name: "Needs you: 2" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Working: 1" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Unread: 1" })).toBeVisible();
    const marks = [...screen.container.querySelectorAll<HTMLElement>("[data-strip-mark]")];
    expect(marks.map((mark) => mark.dataset.stripMark)).toEqual([
      "environment-1:needs-old",
      "environment-1:needs-new",
      "environment-1:unread",
    ]);
    expect(marks[1]!.getAttribute("aria-current")).toBe("page");
    expect(marks[0]!.hasAttribute("aria-current")).toBe(false);
    expect(marks[2]!.getAttribute("aria-label")).toBe("Thread unread · Finished");
  });

  it("puts a thread on the stage from its mark", async () => {
    cards.current = [card("needs", "needs", 1)];
    await using screen = await render(<ThreadBoardStrip stageCardKey={null} inert={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Thread needs · Approval" }));
    await vi.waitFor(() =>
      expect(screen.router!.history.location.pathname).toBe("/environment-1/needs"),
    );
  });

  it("slides the board over the work from its icon, and starts a new thread", async () => {
    useBoardLevels.setState({ flyoutOpen: false });
    using _reset = { [Symbol.dispose]: () => useBoardLevels.setState({ flyoutOpen: false }) };
    cards.current = [];
    await using screen = await render(<ThreadBoardStrip stageCardKey={null} inert={false} />);
    const boardButton = screen.getByRole("button", { name: "Board (B)" });
    await userEvent.click(boardButton);
    expect(useBoardLevels.getState().flyoutOpen).toBe(true);
    await expect.element(boardButton).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(boardButton);
    expect(useBoardLevels.getState().flyoutOpen).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: /New thread/ }));
    expect(startNewThread).toHaveBeenCalledOnce();
  });
});
