// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type ContextMenuItem } from "@t3tools/contracts/ipc";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import type { BoardCard, BoardLane } from "./threadBoard.logic";

const menu = vi.hoisted(() => ({
  show: vi.fn(),
  run: vi.fn(),
  visit: vi.fn(),
  updateMetadata: vi.fn(),
  respond: vi.fn(),
  confirm: vi.fn(),
  canOperate: true,
  running: false,
}));

vi.mock(import("../../localApi"), async (original) => ({
  ...(await original()),
  readLocalApi: (() => ({
    contextMenu: { show: menu.show, close: () => {} },
    dialogs: { confirm: menu.confirm },
  })) as never,
}));
// An approval card and its menu read the pending request from the thread's detail.
vi.mock(import("../../state/threads"), async (original) => {
  const actual = await original();
  const requests = Atom.make({
    approvals: [
      {
        requestId: "request-1",
        requestKind: "command",
        detail: "rm -rf build",
        responseCapability: "live",
        options: [
          { decision: "decline", label: "Deny" },
          { decision: "acceptForSession", label: "Allow for this thread", warning: "Careful" },
          { decision: "cancel", label: "Cancel" },
          { decision: "accept", label: "Allow once" },
        ],
      },
    ],
    userInputs: [],
  });
  return {
    ...actual,
    environmentThreadDetails: {
      ...actual.environmentThreadDetails,
      pendingRequestsAtom: (() => requests) as never,
    },
  };
});
vi.mock(import("../../state/use-atom-command"), () => ({
  useAtomCommand: (() => menu.respond) as never,
}));
// Upstream's hook builds and runs the menu; this stand-in lists its real items.
vi.mock(import("../../hooks/useThreadActionMenu"), async () => {
  const { buildThreadActionMenuItems } = await import("../threadActionMenu.logic");
  return {
    useThreadActionMenu: ((input: { onStartRename: () => void }) => ({
      readMenu: () => ({
        items: buildThreadActionMenuItems({
          canOperate: true,
          branch: null,
          isPinned: false,
          isSettled: false,
          autoSettleEnabled: true,
          isSnoozed: false,
          canSnoozeNow: true,
          isRegeneratingTitle: false,
          isRunning: menu.running,
          hasCompletedRun: true,
          supports: {
            settlement: true,
            autoSettleOptOut: false,
            snooze: true,
            pinning: true,
            titleRegeneration: false,
          },
          snoozePresets: [],
        }),
        run: async (action: string) => {
          menu.run(action);
          if (action === "rename") input.onStartRename();
        },
      }),
    })) as never,
  };
});
vi.mock(import("../../hooks/useThreadActions"), async (original) => ({
  ...(await original()),
  useThreadActions: (() => ({})) as never,
  useMarkThreadVisited: (() => menu.visit) as never,
}));
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useProject: () => null,
  useQuietThreadShell: () => null,
  readThreadShell: (() => ({
    title: "Thread a",
    runtime: menu.running ? { status: "running" } : null,
  })) as never,
}));
vi.mock(import("../chat/guestShareAvailability"), async (original) => ({
  ...(await original()),
  canShareWithGuestAtom: (() => Atom.make(false)) as never,
}));
vi.mock(import("../../state/session"), async (original) => ({
  ...(await original()),
  useEnvironmentScope: (() => menu.canOperate) as never,
  readEnvironmentScope: (() => menu.canOperate) as never,
}));
vi.mock(import("../../state/use-orchestration-command"), async (original) => ({
  ...(await original()),
  useOrchestrationCommand: (() => menu.updateMetadata) as never,
}));

import { useBoardCardMenu } from "./boardCardMenu";
import { ThreadBoardCard } from "./ThreadBoardCard";
import { ThreadBoardCardMenu } from "./ThreadBoardCardMenu";

const COMPLETED_AT = "2026-11-29T10:00:00.000Z";

function card(lane: BoardLane, status: BoardCard["status"] = "ready"): BoardCard {
  return {
    lane,
    status,
    activityAt: COMPLETED_AT,
    thread: {
      id: ThreadId.make("a"),
      environmentId: EnvironmentId.make("env"),
      projectId: ProjectId.make("alpha"),
      title: "Thread a",
      pullRequests: [],
      latestRun: { status: "completed", completedAt: COMPLETED_AT },
      runtime: null,
      pinnedAt: null,
    } as never,
  };
}

/** The board's card in a lane (keyed by it, so a lane change remounts it) with the one menu. */
function Board(props: {
  lane: BoardLane | null;
  status?: BoardCard["status"];
  onOpen?: () => void;
}) {
  return (
    <>
      {props.lane === null ? null : (
        <ThreadBoardCard
          key={props.lane}
          card={card(props.lane, props.status)}
          cardKey="env:a"
          lane={props.lane}
          onStage={false}
          tabStop
          onOpen={props.onOpen ?? (() => {})}
          onFocus={() => {}}
        />
      )}
      <ThreadBoardCardMenu />
    </>
  );
}

const openButton = () => page.getByRole("button", { name: "Open Thread a" });
const titleField = () => page.getByRole("textbox", { name: "Thread title" });
const shownIds = () =>
  (menu.show.mock.lastCall![0] as ReadonlyArray<ContextMenuItem>).map((item) => item.id);

async function startRename() {
  menu.show.mockResolvedValueOnce("rename");
  await userEvent.click(openButton(), { button: "right" });
  await expect.element(titleField()).toHaveFocus();
}

/** The menu answers nothing until a test says what was picked, and no rename carries over. */
function freshMenu(): Disposable {
  const reset = () => {
    menu.show.mockReset().mockResolvedValue(null);
    menu.run.mockReset();
    menu.visit.mockReset();
    menu.updateMetadata.mockReset().mockResolvedValue(AsyncResult.success(undefined));
    menu.respond.mockReset().mockResolvedValue(AsyncResult.success(undefined));
    menu.confirm.mockReset().mockResolvedValue(true);
    menu.canOperate = true;
    menu.running = false;
    useBoardCardMenu.setState({ request: null, rename: null });
  };
  reset();
  return { [Symbol.dispose]: reset };
}

describe("ThreadBoardCard menu", () => {
  it("opens the thread menu on right-click without opening the thread", async () => {
    using _menu = freshMenu();
    const onOpen = vi.fn();
    await using _screen = await render(<Board lane="done" onOpen={onOpen} />);
    menu.show.mockResolvedValueOnce("delete");
    await userEvent.click(openButton(), { button: "right" });

    await expect.poll(() => menu.run.mock.calls).toEqual([["delete"]]);
    expect(shownIds()).toEqual(
      expect.arrayContaining(["pin", "rename", "mark-unread", "copy", "archive", "delete"]),
    );
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("offers Mark read instead of Mark unread on an unread card", async () => {
    using _menu = freshMenu();
    await using _screen = await render(<Board lane="unread" />);
    menu.show.mockResolvedValueOnce("mark-read");
    await userEvent.click(openButton(), { button: "right" });

    await expect
      .poll(() => menu.visit.mock.calls)
      .toEqual([[{ environmentId: "env", threadId: "a" }, COMPLETED_AT]]);
    expect(shownIds()).toContain("mark-read");
    expect(shownIds()).not.toContain("mark-unread");
    expect(menu.run).not.toHaveBeenCalled();
  });

  it("answers an approval with its other options, asking first about a warned one", async () => {
    using _menu = freshMenu();
    await using _screen = await render(<Board lane="needs" status="approval" />);
    menu.show.mockResolvedValueOnce("approval:cancel");
    await userEvent.click(openButton(), { button: "right" });

    await expect
      .poll(() => menu.respond.mock.calls)
      .toEqual([
        [
          {
            environmentId: "env",
            input: { threadId: "a", requestId: "request-1", decision: "cancel" },
          },
        ],
      ]);
    // Decline and Approve stay on the card.
    expect((menu.show.mock.lastCall![0] as ReadonlyArray<ContextMenuItem>)[0]).toMatchObject({
      id: "approval-options",
      label: "More approval options",
      children: [
        { id: "approval:acceptForSession", label: "Allow for this thread" },
        { id: "approval:cancel", label: "Cancel" },
      ],
    });
    expect(menu.confirm).not.toHaveBeenCalled();
    await expect.poll(() => useBoardCardMenu.getState().request).toBeNull();

    menu.respond.mockClear();
    menu.confirm.mockResolvedValueOnce(false);
    menu.show.mockResolvedValueOnce("approval:acceptForSession");
    await userEvent.click(openButton(), { button: "right" });
    await expect.poll(() => menu.confirm.mock.calls).toEqual([["Allow for this thread\nCareful"]]);
    await expect.poll(() => useBoardCardMenu.getState().request).toBeNull();
    expect(menu.respond).not.toHaveBeenCalled();
  });

  it("says why a running thread cannot be archived", async () => {
    using _menu = freshMenu();
    await using screen = await render(<Board lane="done" />);
    const archive = () =>
      (menu.show.mock.lastCall![0] as ReadonlyArray<ContextMenuItem>).find(
        (item) => item.id === "archive",
      );
    await userEvent.click(openButton(), { button: "right" });
    await expect.poll(() => archive()).toMatchObject({ disabled: false });
    expect(archive()!.detail).toBeUndefined();

    menu.running = true;
    await screen.rerender(<Board lane="working" />);
    await userEvent.click(openButton(), { button: "right" });
    await expect
      .poll(() => archive())
      .toMatchObject({ disabled: true, detail: "Stop the thread to archive" });
  });

  it("opens from the keyboard and from the card's More button", async () => {
    using _menu = freshMenu();
    await using screen = await render(<Board lane="done" />);
    (openButton().element() as HTMLElement).focus();
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.poll(() => menu.show.mock.calls.length).toBe(1);
    expect(menu.show.mock.lastCall![2]).toBe("keyboard");

    await userEvent.keyboard("{ContextMenu}");
    await expect.poll(() => menu.show.mock.calls.length).toBe(2);

    await userEvent.click(screen.getByRole("button", { name: "Thread actions for Thread a" }), {
      force: true,
    });
    await expect.poll(() => menu.show.mock.calls.length).toBe(3);
  });

  it("keeps the menu for a connection that cannot change threads, without the actions", async () => {
    using _menu = freshMenu();
    menu.canOperate = false;
    await using screen = await render(<Board lane="done" />);
    expect(screen.getByRole("button", { name: "Settle thread" }).query()).toBeNull();
    expect(
      screen.getByRole("button", { name: "Thread actions for Thread a" }).query(),
    ).not.toBeNull();
  });

  it("renames in place, keeping what was typed when the card changes lane", async () => {
    using _menu = freshMenu();
    await using screen = await render(<Board lane="working" />);
    await startRename();
    await userEvent.keyboard("Better name");

    await screen.rerender(<Board lane="unread" />);
    await expect.element(titleField()).toHaveValue("Better name");
    await expect.element(titleField()).toHaveFocus();
    await userEvent.keyboard("!{Enter}");

    expect(menu.updateMetadata).toHaveBeenCalledExactlyOnceWith({
      environmentId: "env",
      input: { threadId: "a", title: "Better name!" },
    });
    expect(titleField().query()).toBeNull();
    await expect.element(openButton()).toHaveFocus();
  });

  it("cancels a rename on Escape", async () => {
    using _menu = freshMenu();
    await using _screen = await render(<Board lane="done" />);
    await startRename();
    await userEvent.keyboard("Nope{Escape}");

    expect(titleField().query()).toBeNull();
    expect(menu.updateMetadata).not.toHaveBeenCalled();
    await expect.element(openButton()).toHaveFocus();
  });

  it("drops the rename when the card leaves the board", async () => {
    using _menu = freshMenu();
    await using screen = await render(<Board lane="done" />);
    await startRename();

    await screen.rerender(<Board lane={null} />);
    await expect.poll(() => useBoardCardMenu.getState().rename).toBeNull();
    expect(menu.updateMetadata).not.toHaveBeenCalled();
  });
});
