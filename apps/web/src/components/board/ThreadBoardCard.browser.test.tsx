// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
// The approval row's layout depends on real styles.
import "~/index.css";

import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type ProviderApprovalOption } from "@t3tools/contracts/providerPolicy";
import type { ReactNode } from "react";
import { page } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import type { BoardCard } from "./threadBoard.logic";

// The card reads the thread's pending approval from its detail; this one hands it over, the same
// object until a test swaps it, like an atom.
const pending = vi.hoisted(() => {
  const requests = (options?: ReadonlyArray<ProviderApprovalOption>) => ({
    approvals: [
      {
        requestId: "request-1",
        requestKind: "command",
        detail: "rm -rf build",
        responseCapability: "live",
        options,
      },
    ],
    userInputs: [],
  });
  return { requests, value: requests() };
});
vi.mock(import("@effect/atom-react"), async (original) => ({
  ...(await original()),
  useAtomValue: (() => pending.value) as never,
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

  // The longest pairs of the app's languages, and the longest a provider sends.
  it.each([
    ["Decline", "Approve"],
    ["Ablehnen", "Genehmigen"],
    ["Отклонить", "Разрешить"],
    ["Deny", "Allow once"],
  ])(
    "on a narrow card, shows %s and %s whole on one row and leaves the ⋯ to the card menu",
    async (decline, approve) => {
      await page.viewport(1440, 900);
      pending.value = pending.requests([
        { decision: "cancel", label: "Cancel" },
        { decision: "decline", label: decline },
        { decision: "accept", label: approve },
      ]);
      using _options = { [Symbol.dispose]: () => void (pending.value = pending.requests()) };
      const container = document.body.appendChild(document.createElement("div"));
      // The card in the board's flyout; beside the stage it is a little wider.
      container.style.width = "188px";
      await using screen = await render(
        <ThreadBoardCard
          card={approvalCard}
          cardKey="env:a"
          lane="needs"
          onStage={false}
          tabStop
          onOpen={() => {}}
          onFocus={() => {}}
        />,
        { container },
      );
      const buttons = [decline, approve].map(
        (name) => screen.getByRole("button", { name, exact: true }).element() as HTMLElement,
      );
      for (const button of buttons) {
        for (const element of [button, button.querySelector("span")!]) {
          expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
        }
      }
      const [first, second] = buttons.map((button) => button.getBoundingClientRect());
      expect(second!.top).toBe(first!.top);
      const card = container.querySelector("article")!.getBoundingClientRect();
      expect(second!.right).toBeLessThanOrEqual(card.right);
      const more = screen.getByRole("button", { name: "More approval options" });
      expect(more.query()).toBeNull();

      // A wide card keeps the ⋯, on the same row.
      container.style.width = "300px";
      await expect.element(more).toBeVisible();
      expect(more.element().getBoundingClientRect().top).toBe(
        buttons[0]!.getBoundingClientRect().top,
      );
    },
  );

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

  it("shows one time on a working card: how long it has been working", async () => {
    vi.setSystemTime(new Date("2026-11-29T12:00:00.000Z"));
    using _clock = { [Symbol.dispose]: () => void vi.useRealTimers() };
    const startedAt = "2026-11-29T11:45:00.000Z";
    const working = {
      ...approvalCard,
      lane: "working",
      status: "working",
      // A last activity two days old, which reads "2d".
      activityAt: "2026-11-27T11:00:00.000Z",
      thread: {
        ...(approvalCard.thread as object),
        runtime: { status: "running", activityStartedAt: startedAt },
        latestRun: { status: "running", startedAt, completedAt: null },
      } as never,
    } satisfies BoardCard;
    const props = { cardKey: "env:a", onStage: false, tabStop: true } as const;
    await using screen = await render(
      <ThreadBoardCard
        {...props}
        card={working}
        lane="working"
        onOpen={() => {}}
        onFocus={() => {}}
      />,
    );
    await expect.element(screen.getByText(/^15m/)).toBeVisible();
    expect(screen.getByText("2d").query()).toBeNull();

    // Without a running clock the card says when it was last active.
    const offline = { ...working, status: "offline" } satisfies BoardCard;
    await screen.rerender(
      <ThreadBoardCard
        {...props}
        card={offline}
        lane="working"
        onOpen={() => {}}
        onFocus={() => {}}
      />,
    );
    await expect.element(screen.getByText("2d")).toBeVisible();
    expect(screen.getByText(/^15m/).query()).toBeNull();
  });

  it("shows a failure as one line without internal ids", async () => {
    const failed = {
      ...approvalCard,
      status: "failed",
      thread: {
        ...(approvalCard.thread as object),
        runtime: {
          status: "failed",
          lastError:
            "Failed to close provider session provider-session:provider-instance:codex.\n    at close",
        },
      } as never,
    } satisfies BoardCard;
    await using screen = await render(
      <ThreadBoardCard
        card={failed}
        cardKey="env:a"
        lane="needs"
        onStage={false}
        tabStop
        onOpen={() => {}}
        onFocus={() => {}}
      />,
    );
    await expect.element(screen.getByText("Failed to close provider session.")).toBeVisible();
    expect(screen.getByText(/provider-instance/).query()).toBeNull();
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
