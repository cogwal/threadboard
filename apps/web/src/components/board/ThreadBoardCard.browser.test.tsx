import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import type { BoardCard } from "./threadBoard.logic";

// The card reads the thread's pending approval from its detail; this one hands it over.
const pending = vi.hoisted(() => ({
  approvals: [
    {
      requestId: "request-1",
      requestKind: "command",
      detail: "rm -rf build",
      responseCapability: "live",
    },
  ],
  userInputs: [],
}));
vi.mock(import("@effect/atom-react"), async (original) => ({
  ...(await original()),
  useAtomValue: (() => pending) as never,
}));
vi.mock(import("../../state/session"), async (original) => ({
  ...(await original()),
  useEnvironmentScope: (() => true) as never,
}));
vi.mock(import("../../state/use-atom-command"), () => ({
  useAtomCommand: (() => async () => ({ _tag: "Success" })) as never,
}));
vi.mock(import("./ThreadBoardCardActions"), () => ({
  ThreadBoardCardActions: ((props: { children?: ReactNode }) => props.children ?? null) as never,
}));

import { ThreadBoardCard } from "./ThreadBoardCard";

const approvalCard = {
  lane: "needs",
  status: "approval",
  activityAt: "2026-11-29T10:00:00.000Z",
  thread: {
    id: ThreadId.make("a"),
    environmentId: EnvironmentId.make("env"),
    projectId: ProjectId.make("alpha"),
    title: "Thread a",
    pullRequests: [],
    latestRun: null,
  } as never,
} satisfies BoardCard;

const tabbableButtons = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLButtonElement>("button")]
    .filter((button) => button.tabIndex >= 0)
    .map((button) => button.getAttribute("aria-label") ?? button.textContent);

describe("ThreadBoardCard", () => {
  it("keeps its approval buttons out of the tab order unless it is the board's tab stop", async () => {
    const props = { card: approvalCard, cardKey: "env:a", lane: "needs", onStage: false } as const;
    await using screen = await render(
      <ThreadBoardCard {...props} tabStop={false} onOpen={() => {}} onFocus={() => {}} />,
    );
    await expect.element(screen.getByRole("button", { name: "Approve" })).toBeVisible();
    expect(tabbableButtons(screen.container)).toEqual([]);

    await screen.rerender(
      <ThreadBoardCard {...props} tabStop onOpen={() => {}} onFocus={() => {}} />,
    );
    expect(tabbableButtons(screen.container)).toEqual(
      expect.arrayContaining(["Open Thread a", "Decline", "Approve"]),
    );
  });

  it("shows Queued while a follow-up waits behind the running turn", async () => {
    const working = {
      ...approvalCard,
      lane: "working",
      status: "working",
      thread: {
        ...(approvalCard.thread as object),
        runtime: { status: "running" },
        latestRun: { status: "queued", completedAt: null },
      } as never,
    } satisfies BoardCard;
    await using screen = await render(
      <ThreadBoardCard
        card={working}
        cardKey="env:a"
        lane="working"
        onStage={false}
        tabStop
        onOpen={() => {}}
        onFocus={() => {}}
      />,
    );
    await expect.element(screen.getByText("Queued")).toBeVisible();
  });

  it("says Finished for a finished turn outside the Done lane, Done only in it", async () => {
    const finished = { ...approvalCard, lane: "done", status: "ready" } satisfies BoardCard;
    const props = { card: finished, cardKey: "env:a", onStage: true, tabStop: true } as const;
    // Opened from Unread: read now, but held in Unread while on stage.
    await using screen = await render(
      <ThreadBoardCard {...props} lane="unread" onOpen={() => {}} onFocus={() => {}} />,
    );
    await expect.element(screen.getByText("Finished")).toBeVisible();

    await screen.rerender(
      <ThreadBoardCard {...props} lane="done" onOpen={() => {}} onFocus={() => {}} />,
    );
    await expect.element(screen.getByText("Done")).toBeVisible();
    expect(screen.getByText("Finished").query()).toBeNull();
  });
});
