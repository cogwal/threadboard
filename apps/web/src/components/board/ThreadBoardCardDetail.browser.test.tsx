// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
// Which Needs-you cards read their thread's detail depends on real layout.
import "~/index.css";

import type { PendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Atom from "effect/reactivity/Atom";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { environmentThreadDetails } from "../../state/threads";
import type { BoardCard } from "./threadBoard.logic";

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

function approvalCard(id: string): BoardCard {
  return {
    lane: "needs",
    status: "approval",
    activityAt: "2026-11-29T10:00:00.000Z",
    thread: {
      id: ThreadId.make(id),
      environmentId: EnvironmentId.make("env"),
      projectId: ProjectId.make("alpha"),
      title: `Thread ${id}`,
      pullRequests: [],
      latestRun: null,
    } as never,
  };
}

const ids = Array.from({ length: 30 }, (_, index) => `t${index}`);

/** The threads whose detail is being read, each with a stand-in request. */
function watchDetails() {
  const reading = new Set<string>();
  const atoms = new Map(
    ids.map((id) => {
      const requests = {
        approvals: [
          {
            requestId: id,
            requestKind: "command",
            detail: `run ${id}`,
            responseCapability: "live",
          },
        ],
        userInputs: [],
      } as unknown as PendingThreadRequests;
      return [
        id,
        Atom.make((get): PendingThreadRequests | null => {
          reading.add(id);
          get.addFinalizer(() => void reading.delete(id));
          return requests;
        }).pipe(Atom.setIdleTTL(0)),
      ];
    }),
  );
  const spy = vi
    .spyOn(environmentThreadDetails, "pendingRequestsAtom")
    .mockImplementation((ref) => atoms.get(ref.threadId)!);
  return { reading, [Symbol.dispose]: () => spy.mockRestore() };
}

function Board(props: { hidden?: boolean }) {
  return (
    <div
      data-board-scroll=""
      style={{ height: 400, overflow: "auto", display: props.hidden ? "none" : "block" }}
    >
      {ids.map((id) => (
        <ThreadBoardCard
          key={id}
          card={approvalCard(id)}
          cardKey={`env:${id}`}
          lane="needs"
          onStage={false}
          tabStop={false}
          onOpen={() => {}}
          onFocus={() => {}}
        />
      ))}
    </div>
  );
}

describe("ThreadBoardCard request detail", () => {
  it("reads it only for the cards near the visible part of the board", async () => {
    using details = watchDetails();
    await using screen = await render(<Board />);
    await expect.element(screen.getByText("run t0")).toBeVisible();
    expect(details.reading.size).toBeLessThan(15);
    expect(details.reading.has("t29")).toBe(false);

    const scroller = screen.container.querySelector<HTMLElement>("[data-board-scroll]")!;
    scroller.scrollTop = scroller.scrollHeight;
    await expect.element(screen.getByText("run t29")).toBeInTheDocument();
    await vi.waitFor(() => expect(details.reading.has("t0")).toBe(false));
    // A card out of reach keeps what it showed, so nothing below it moves.
    expect(screen.getByText("run t0").query()).not.toBeNull();
  });

  it("reads nothing while the board is hidden", async () => {
    using details = watchDetails();
    await using screen = await render(<Board />);
    await vi.waitFor(() => expect(details.reading.size).toBeGreaterThan(0));
    await screen.rerender(<Board hidden />);
    await vi.waitFor(() => expect(details.reading.size).toBe(0));
  });
});
