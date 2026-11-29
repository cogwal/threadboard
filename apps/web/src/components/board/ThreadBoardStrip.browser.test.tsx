import { userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { useBoardLevels } from "./boardLevels";
import type { BoardCard, BoardLane } from "./threadBoard.logic";
import { ThreadBoardStrip, type StripCard } from "./ThreadBoardStrip";

function card(id: string, lane: BoardLane, minute: number): BoardCard {
  return {
    thread: { environmentId: "environment-1", id, projectId: "project-1", title: `Thread ${id}` },
    status: lane === "needs" ? "approval" : lane === "working" ? "working" : "ready",
    lane,
    activityAt: `2026-11-29T10:${String(minute).padStart(2, "0")}:00.000Z`,
  } as never;
}

const shown = (entry: BoardCard, lane: BoardLane = entry.lane): StripCard => ({
  card: entry,
  lane,
  activityAt: entry.activityAt,
});

async function renderStrip(cards: ReadonlyArray<StripCard>, stageCardKey: string | null = null) {
  const onOpen = vi.fn();
  const onNewThread = vi.fn();
  const screen = await render(
    <ThreadBoardStrip
      cards={cards}
      stageCardKey={stageCardKey}
      projectLabels={new Map()}
      inert={false}
      onOpen={onOpen}
      onNewThread={onNewThread}
    />,
  );
  return Object.assign(screen, { onOpen, onNewThread });
}

describe("ThreadBoardStrip", () => {
  it("counts the lanes and lists the threads that want you, the open one marked", async () => {
    await using screen = await renderStrip(
      [
        shown(card("needs-new", "needs", 9)),
        shown(card("needs-old", "needs", 1)),
        shown(card("running", "working", 5)),
        shown(card("unread", "unread", 4)),
        shown(card("done", "done", 3)),
      ],
      "environment-1:needs-new",
    );
    // Needs you is the board icon's badge, not a count of its own.
    expect(screen.getByRole("button", { name: /^Needs you/ }).query()).toBeNull();
    await expect.element(screen.getByRole("button", { name: "Board (B)" })).toHaveTextContent("2");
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

  it("shows the card on stage in the lane the board holds it in", async () => {
    // Opened from Unread, now read (Done), and the board still shows it in Unread.
    const opened = card("opened", "done", 2);
    await using screen = await renderStrip([shown(opened, "unread")], "environment-1:opened");
    await expect.element(screen.getByRole("button", { name: "Unread: 1" })).toBeVisible();
    const mark = screen.container.querySelector<HTMLElement>("[data-strip-mark]")!;
    expect(mark.getAttribute("aria-current")).toBe("page");
    expect(mark.getAttribute("aria-label")).toBe("Thread opened · Finished");
  });

  it("says Finished, not Checks failing, for a finished thread held in Needs you", async () => {
    const finished = card("approved", "done", 2);
    await using screen = await renderStrip([shown(finished, "needs")], "environment-1:approved");
    const mark = screen.container.querySelector<HTMLElement>("[data-strip-mark]")!;
    expect(mark.getAttribute("aria-label")).toBe("Thread approved · Finished");
  });

  it("puts a thread on the stage from its mark", async () => {
    const needs = card("needs", "needs", 1);
    await using screen = await renderStrip([shown(needs)]);
    await userEvent.click(screen.getByRole("button", { name: "Thread needs · Approval" }));
    expect(screen.onOpen).toHaveBeenCalledWith(needs.thread);
  });

  it("slides the board over the work from its icon, and starts a new thread", async () => {
    useBoardLevels.setState({ flyoutOpen: false });
    using _reset = { [Symbol.dispose]: () => useBoardLevels.setState({ flyoutOpen: false }) };
    await using screen = await renderStrip([]);
    const boardButton = screen.getByRole("button", { name: "Board (B)" });
    await userEvent.click(boardButton);
    expect(useBoardLevels.getState().flyoutOpen).toBe(true);
    await expect.element(boardButton).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(boardButton);
    expect(useBoardLevels.getState().flyoutOpen).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: /New thread/ }));
    expect(screen.onNewThread).toHaveBeenCalledOnce();
  });

  it("always gives the thread on stage a mark, and opens the board from +N", async () => {
    useBoardLevels.setState({ flyoutOpen: false });
    using _reset = { [Symbol.dispose]: () => useBoardLevels.setState({ flyoutOpen: false }) };
    const needs = Array.from({ length: 9 }, (_, index) => shown(card(`n${index}`, "needs", index)));
    const open = shown(card("open", "done", 30));
    await using screen = await renderStrip([...needs, open], "environment-1:open");
    const marks = [...screen.container.querySelectorAll<HTMLElement>("[data-strip-mark]")];
    expect(marks.at(-1)!.dataset.stripMark).toBe("environment-1:open");
    expect(marks.at(-1)!.className).toContain("bg-accent");
    const more = screen.getByRole("button", { name: /more on the board$/ });
    await expect.element(more).toHaveTextContent(`+${10 - marks.length}`);
    await userEvent.click(more);
    expect(useBoardLevels.getState().flyoutOpen).toBe(true);
  });

  it("colours each dot by status and divides Needs you from Unread", async () => {
    const failed = { ...card("failed", "needs", 1), status: "failed" } as BoardCard;
    const question = { ...card("question", "needs", 2), status: "input" } as BoardCard;
    await using screen = await renderStrip([
      shown(failed),
      shown(question),
      shown(card("approval", "needs", 3)),
      shown(card("unread", "unread", 4)),
    ]);
    const dots = [...screen.container.querySelectorAll<HTMLElement>("[data-strip-dot]")];
    expect(dots.map((dot) => dot.dataset.stripDot)).toEqual([
      "bg-destructive",
      "bg-indigo-500",
      "bg-warning",
      "bg-success",
    ]);
    expect(screen.container.querySelectorAll("[data-strip-divider]")).toHaveLength(1);
  });

  it("drops the (B) hint while the right panel's launcher owns the letter", async () => {
    const launcher = document.createElement("div");
    launcher.setAttribute("data-surface-launcher-keys", "bdt");
    document.body.append(launcher);
    using _launcher = { [Symbol.dispose]: () => launcher.remove() };
    await using screen = await renderStrip([]);
    await expect.element(screen.getByRole("button", { name: "Board", exact: true })).toBeVisible();
  });
});
