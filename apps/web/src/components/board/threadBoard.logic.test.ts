import { INDEFINITE_SNOOZE_UNTIL } from "@t3tools/client-runtime/state/thread-settled";
import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import type { SidebarThreadStatus } from "../Sidebar.logic";
import {
  BOARD_STAGE_WIDTH,
  buildBoardSwimlanes,
  countBoardLanesThatFit,
  hasQueuedFollowUp,
  holdSwimlaneOrder,
  resolveAdjacentInOrder,
  resolveAttentionOrder,
  resolveBoardArrowTarget,
  resolveBoardCard,
  resolveBoardLane,
  resolveBoardProjectScope,
  resolveBoardSeenAt,
  resolveBoardWidth,
  resolveFullBoardLanes,
  resolveStagePin,
  resolveStripMarks,
  resolveWakeStyle,
  summarizeBoardError,
  type BoardLane,
  type BoardSwimlaneCard,
} from "./threadBoard.logic";

describe("resolveBoardLane", () => {
  it.each<[SidebarThreadStatus, BoardLane]>([
    ["approval", "needs"],
    ["input", "needs"],
    ["request", "needs"],
    ["limited", "needs"],
    ["failed", "needs"],
    ["preparing", "working"],
    ["working", "working"],
    ["waiting", "working"],
    ["connecting", "working"],
    ["reconnecting", "working"],
    ["offline", "working"],
    ["ready", "done"],
  ])("puts a %s thread in %s", (status, lane) => {
    expect(resolveBoardLane({ status, pullRequestChecksFailing: false, unread: false })).toBe(lane);
  });

  it("keeps a finished turn in Unread until the thread is opened", () => {
    expect(
      resolveBoardLane({ status: "ready", pullRequestChecksFailing: false, unread: true }),
    ).toBe("unread");
  });

  it("only sorts finished turns by read state", () => {
    expect(
      resolveBoardLane({ status: "working", pullRequestChecksFailing: false, unread: true }),
    ).toBe("working");
  });

  it("moves a finished thread whose pull request checks fail to Needs you, read or not", () => {
    for (const unread of [true, false]) {
      expect(resolveBoardLane({ status: "ready", pullRequestChecksFailing: true, unread })).toBe(
        "needs",
      );
    }
  });
});

describe("buildBoardSwimlanes", () => {
  const environmentId = EnvironmentId.make("env");
  const group = (name: string) => ({
    projectKey: name,
    memberProjectRefs: [{ environmentId, projectId: ProjectId.make(name) }],
  });
  const card = (project: string, lane: BoardLane, minute: number, id = `${project}-${minute}`) => ({
    id,
    lane,
    activityAt: `2026-11-25T10:${String(minute).padStart(2, "0")}:00.000Z`,
    thread: { environmentId, projectId: ProjectId.make(project) },
  });
  const ids = (cards: ReadonlyArray<BoardSwimlaneCard & { id: string }>) => cards.map((c) => c.id);

  it("puts projects with a Needs-you card first and keeps sidebar order otherwise", () => {
    const swimlanes = buildBoardSwimlanes(
      [group("alpha"), group("beta"), group("gamma"), group("empty")],
      [card("alpha", "done", 1), card("beta", "working", 2), card("gamma", "needs", 3)],
    );
    expect(swimlanes.map((swimlane) => swimlane.group.projectKey)).toEqual([
      "gamma",
      "alpha",
      "beta",
    ]);
  });

  it("orders Needs you oldest first and the other lanes newest first", () => {
    const [swimlane] = buildBoardSwimlanes(
      [group("alpha")],
      [
        card("alpha", "needs", 5),
        card("alpha", "needs", 1),
        card("alpha", "done", 1),
        card("alpha", "done", 5),
      ],
    );
    expect(ids(swimlane!.lanes.needs)).toEqual(["alpha-1", "alpha-5"]);
    expect(ids(swimlane!.lanes.done)).toEqual(["alpha-5", "alpha-1"]);
  });

  it("puts woken cards on top of their lane, latest wake first", () => {
    const woken = (minute: number, wokeMinute: number, lane: BoardLane) => ({
      ...card("alpha", lane, minute),
      wokeAt: `2026-11-25T11:${String(wokeMinute).padStart(2, "0")}:00.000Z`,
    });
    const [swimlane] = buildBoardSwimlanes(
      [group("alpha")],
      [
        card("alpha", "needs", 1),
        woken(9, 1, "needs"),
        woken(8, 2, "needs"),
        card("alpha", "done", 7),
        woken(2, 3, "done"),
      ],
    );
    expect(ids(swimlane!.lanes.needs)).toEqual(["alpha-8", "alpha-9", "alpha-1"]);
    expect(ids(swimlane!.lanes.done)).toEqual(["alpha-2", "alpha-7"]);
  });

  it("keeps an empty swimlane for a kept project, in sidebar order", () => {
    const swimlanes = buildBoardSwimlanes(
      [group("alpha"), group("fresh"), group("beta")],
      [card("alpha", "done", 1), card("beta", "needs", 2)],
      new Set([`${environmentId}:fresh`]),
    );
    expect(swimlanes.map((swimlane) => swimlane.group.projectKey)).toEqual([
      "beta",
      "alpha",
      "fresh",
    ]);
    expect(swimlanes[2]!.lanes).toEqual({ needs: [], working: [], unread: [], done: [] });
  });

  it("puts drafts below every request in Needs you, newest draft first, without ranking the project", () => {
    const draft = (minute: number) => ({
      ...card("alpha", "needs", minute),
      kind: "draft" as const,
    });
    const swimlanes = buildBoardSwimlanes(
      [group("alpha"), group("beta")],
      [draft(1), draft(5), card("alpha", "needs", 9), card("beta", "needs", 3)],
    );
    expect(swimlanes.map((swimlane) => swimlane.group.projectKey)).toEqual(["alpha", "beta"]);
    expect(ids(swimlanes[0]!.lanes.needs)).toEqual(["alpha-9", "alpha-5", "alpha-1"]);
    // A project whose Needs you holds only a draft keeps its sidebar place.
    expect(
      buildBoardSwimlanes([group("beta"), group("alpha")], [draft(1), card("beta", "done", 3)]).map(
        (swimlane) => swimlane.group.projectKey,
      ),
    ).toEqual(["beta", "alpha"]);
  });

  it("drops cards whose project is not in any group", () => {
    expect(buildBoardSwimlanes([group("alpha")], [card("stray", "done", 1)])).toEqual([]);
  });
});

describe("resolveWakeStyle", () => {
  // This device's clock, like the labels.
  const at = (day: number, hour: number) => new Date(2026, 10, day, hour).toISOString();
  const now = new Date(2026, 10, 25, 23);

  it.each([
    { until: at(25, 23), style: "time" },
    { until: at(26, 5), style: "time" },
    { until: at(26, 13), style: "weekday" },
    { until: at(30, 9), style: "weekday" },
    { until: at(32, 9), style: "date" },
    { until: INDEFINITE_SNOOZE_UNTIL, style: "never" },
  ])("tells a wake at $until by $style", ({ until, style }) => {
    expect(resolveWakeStyle(until, now)).toBe(style);
  });
});

describe("holdSwimlaneOrder", () => {
  it("takes the sorted order without a held one", () => {
    expect(holdSwimlaneOrder(null, ["beta", "alpha"])).toEqual(["beta", "alpha"]);
  });

  it("keeps held rows in place, puts new ones last and remembers rows that left", () => {
    expect(holdSwimlaneOrder(["alpha", "beta"], ["gamma", "beta", "alpha"])).toEqual([
      "alpha",
      "beta",
      "gamma",
    ]);
    expect(holdSwimlaneOrder(["alpha", "beta"], ["beta"])).toEqual(["alpha", "beta"]);
  });
});

describe("hasQueuedFollowUp", () => {
  const thread = (runtime: string | null, latestRun: string | null) =>
    ({
      runtime: runtime === null ? null : { status: runtime },
      latestRun: latestRun === null ? null : { status: latestRun },
    }) as never;

  it.each(["preparing", "starting", "running", "waiting"])(
    "sees a queued run behind a %s one",
    (runtime) => {
      expect(hasQueuedFollowUp(thread(runtime, "queued"))).toBe(true);
    },
  );

  it.each([
    // Nothing queued behind the running turn.
    { runtime: "running", latestRun: "running" },
    // Setting up the first turn.
    { runtime: "preparing", latestRun: "preparing" },
    // A queued run with nothing live ahead of it is about to start.
    { runtime: "queued", latestRun: "queued" },
    { runtime: null, latestRun: null },
  ])("does not for $runtime with a $latestRun latest run", ({ runtime, latestRun }) => {
    expect(hasQueuedFollowUp(thread(runtime, latestRun))).toBe(false);
  });
});

describe("failures wait until they are handled", () => {
  const now = "2026-11-25T12:00:00.000Z";
  const failedAt = "2026-11-25T10:00:00.000Z";
  const failed = (overrides: object = {}) =>
    ({
      hasPendingApprovals: false,
      hasPendingUserInput: false,
      pendingBackgroundTasks: [],
      pullRequests: [],
      runtime: { status: "failed", updatedAt: failedAt },
      latestRun: { status: "failed", completedAt: failedAt },
      latestUserMessageAt: null,
      settledOverride: null,
      snoozedAt: null,
      snoozedUntil: null,
      updatedAt: failedAt,
      // Opened after it failed.
      lastVisitedAt: "2026-11-25T11:00:00.000Z",
      ...overrides,
    }) as never;

  it("keeps an opened failure in Needs you", () => {
    expect(resolveBoardCard(failed(), now)).toMatchObject({ lane: "needs", status: "failed" });
  });

  it("keeps an opened failure with the visit tracked only on this device", () => {
    const thread = failed({ lastVisitedAt: undefined });
    expect(resolveBoardCard(thread, now, "2026-11-25T11:00:00.000Z")?.lane).toBe("needs");
  });

  it("keeps an opened usage limit in Needs you", () => {
    const runtime = { status: "failed", lastErrorClass: "usage_limit", updatedAt: failedAt };
    expect(resolveBoardCard(failed({ runtime }), now)).toMatchObject({
      lane: "needs",
      status: "limited",
    });
  });

  it("keeps opened failing checks in Needs you", () => {
    const thread = failed({
      runtime: { status: "completed", updatedAt: failedAt },
      latestRun: { status: "completed", completedAt: failedAt },
      pullRequests: [
        {
          number: 7,
          relation: "own",
          snapshot: { state: "open", isDraft: false, checksState: "failing" },
        },
      ],
    });
    expect(resolveBoardCard(thread, now)?.lane).toBe("needs");
  });

  it.each([
    { how: "retried", overrides: { runtime: { status: "running" } }, lane: "working" },
    {
      how: "followed by a finished turn",
      overrides: {
        runtime: { status: "completed" },
        latestRun: { status: "completed", completedAt: "2026-11-25T11:30:00.000Z" },
      },
      lane: "unread",
    },
  ])("lets it go once it is $how", ({ overrides, lane }) => {
    expect(resolveBoardCard(failed(overrides), now)?.lane).toBe(lane);
  });

  it("leaves the board once settled, and once snoozed after the failure", () => {
    expect(resolveBoardCard(failed({ settledOverride: "settled" }), now)).toBeNull();
    const snoozed = failed({
      snoozedAt: "2026-11-25T11:00:00.000Z",
      snoozedUntil: "2026-11-26T09:00:00.000Z",
    });
    expect(resolveBoardCard(snoozed, now)).toBeNull();
  });
});

describe("summarizeBoardError", () => {
  it.each([
    {
      error:
        "Failed to open provider instance codex session provider-session:thread:0b1c2d3e-aaaa-bbbb-cccc-0123456789ab:codex.",
      shown: "Failed to open provider instance codex session.",
    },
    {
      error: "Failed to close provider session provider-session:provider-instance:claudeAgent.",
      shown: "Failed to close provider session.",
    },
    {
      error: "Run (run:thread:0b1c2d3e-aaaa-bbbb-cccc-0123456789ab:ordinal:3) stopped.",
      shown: "Run stopped.",
    },
    {
      error: "\nThe process exited with code 1.\n    at spawn (node:child_process:42)",
      shown: "The process exited with code 1.",
    },
    // Words that only look like ids stay.
    {
      error: "npm run:build failed: see thread:main",
      shown: "npm run:build failed: see thread:main",
    },
    // Nothing left to say without the id.
    {
      error: "provider-session:provider-instance:codex",
      shown: "provider-session:provider-instance:codex",
    },
  ])("shows $error as one readable line", ({ error, shown }) => {
    expect(summarizeBoardError(error)).toBe(shown);
  });

  it("has nothing to show without an error", () => {
    expect(summarizeBoardError(null)).toBeNull();
    expect(summarizeBoardError("  \n ")).toBeNull();
  });
});

describe("resolveStagePin", () => {
  const card = (lane: BoardLane, wokeAt: string | null = null) => ({ lane, wokeAt });
  const opened = (lane: BoardLane) => resolveStagePin(null, "a", card(lane));

  it.each<[BoardLane, BoardLane]>([
    ["unread", "done"],
    ["needs", "unread"],
    ["needs", "done"],
  ])("holds a card in %s that would move to %s", (from, to) => {
    expect(resolveStagePin(opened(from), "a", card(to))?.lane).toBe(from);
  });

  it.each<[BoardLane, BoardLane]>([
    ["working", "needs"],
    ["unread", "needs"],
    ["unread", "working"],
    ["needs", "working"],
    ["done", "needs"],
    ["working", "unread"],
    ["working", "done"],
    ["done", "working"],
  ])("moves a card in %s to %s at once", (from, to) => {
    expect(resolveStagePin(opened(from), "a", card(to))?.lane).toBe(to);
  });

  it("holds a card that moved into Needs you while on stage", () => {
    const waiting = resolveStagePin(opened("working"), "a", card("needs"));
    expect(resolveStagePin(waiting, "a", card("done"))?.lane).toBe("needs");
  });

  it("moves an Unread card to Working when it is prompted after being read", () => {
    const read = resolveStagePin(opened("unread"), "a", card("done"));
    const prompted = resolveStagePin(read, "a", card("working"));
    expect(prompted?.lane).toBe("working");
    expect(resolveStagePin(prompted, "a", card("done"))?.lane).toBe("done");
  });

  it("starts afresh for another card, and ends with the stage", () => {
    expect(resolveStagePin(opened("needs"), "b", card("done"))).toMatchObject({
      key: "b",
      lane: "done",
    });
    expect(resolveStagePin(opened("needs"), "b", undefined)).toBeNull();
    expect(resolveStagePin(opened("needs"), null, undefined)).toBeNull();
  });
});

describe("woken cards", () => {
  const now = "2026-11-25T12:00:00.000Z";
  const wokeAt = "2026-11-25T11:00:00.000Z";
  const thread = (overrides: object) =>
    ({
      hasPendingApprovals: false,
      hasPendingUserInput: false,
      pendingBackgroundTasks: [],
      pullRequests: [],
      runtime: null,
      latestRun: null,
      latestUserMessageAt: null,
      settledOverride: null,
      snoozedAt: "2026-11-25T09:00:00.000Z",
      snoozedUntil: wokeAt,
      updatedAt: "2026-11-25T09:00:00.000Z",
      lastVisitedAt: "2026-11-25T09:00:00.000Z",
      ...overrides,
    }) as never;

  it("stay off the board while snoozed and come back woken", () => {
    expect(resolveBoardCard(thread({}), "2026-11-25T10:00:00.000Z")).toBeNull();
    expect(resolveBoardCard(thread({}), now)?.wokeAt).toBe(wokeAt);
  });

  it("stop being woken once the thread is opened", () => {
    const opened = thread({ lastVisitedAt: "2026-11-25T11:30:00.000Z" });
    expect(resolveBoardCard(opened, now)?.wokeAt).toBeNull();
  });

  it("are woken early when the thread starts waiting on you", () => {
    const failedAt = "2026-11-25T09:30:00.000Z";
    const card = resolveBoardCard(
      thread({
        snoozedUntil: "2026-11-26T09:00:00.000Z",
        runtime: { status: "failed", updatedAt: failedAt },
        latestRun: { status: "failed", completedAt: failedAt },
      }),
      now,
    );
    expect(card).toMatchObject({ lane: "needs", wokeAt: failedAt });
  });

  it("are marked read at the wake when it came after the run finished", () => {
    const card = (completedAt: string | null, woke: string | null) =>
      resolveBoardSeenAt({ thread: { latestRun: { completedAt } } as never, wokeAt: woke });
    expect(card("2026-11-25T10:00:00.000Z", wokeAt)).toBe(wokeAt);
    expect(card(now, wokeAt)).toBe(now);
    expect(card(now, null)).toBe(now);
    expect(card(null, null)).toBeNull();
  });
});

describe("resolveBoardProjectScope", () => {
  const group = (name: string, ...environments: string[]) => ({
    projectKey: name,
    memberProjectRefs: environments.map((environment) => ({
      environmentId: EnvironmentId.make(environment),
      projectId: ProjectId.make(name),
    })),
  });
  const groups = [group("alpha", "local", "remote"), group("beta", "local")];

  it("covers every environment's copy of the selected projects", () => {
    expect(resolveBoardProjectScope(groups, ["alpha"])).toEqual(
      new Set(["local:alpha", "remote:alpha"]),
    );
  });

  it.each([{ selected: [] }, { selected: ["removed"] }])(
    "filters nothing for $selected",
    ({ selected }) => {
      expect(resolveBoardProjectScope(groups, selected)).toBeNull();
    },
  );
});

describe("resolveBoardArrowTarget", () => {
  // Two swimlanes; lanes are Needs you, Working, Done.
  const grid = [
    [["a1", "a2"], [], ["a3"]],
    [["b1"], ["b2", "b3"], []],
  ];

  it("walks a lane down and up across swimlanes", () => {
    expect(resolveBoardArrowTarget(grid, "a1", "ArrowDown")).toBe("a2");
    expect(resolveBoardArrowTarget(grid, "a2", "ArrowDown")).toBe("b1");
    expect(resolveBoardArrowTarget(grid, "b1", "ArrowUp")).toBe("a2");
    expect(resolveBoardArrowTarget(grid, "b1", "ArrowDown")).toBeNull();
  });

  it("skips empty lanes sideways and keeps the row position when it can", () => {
    expect(resolveBoardArrowTarget(grid, "a2", "ArrowRight")).toBe("a3");
    expect(resolveBoardArrowTarget(grid, "a3", "ArrowLeft")).toBe("a1");
    expect(resolveBoardArrowTarget(grid, "b1", "ArrowRight")).toBe("b2");
    expect(resolveBoardArrowTarget(grid, "b3", "ArrowRight")).toBeNull();
  });

  it("returns null for a card that is not on the board", () => {
    expect(resolveBoardArrowTarget(grid, "gone", "ArrowDown")).toBeNull();
  });
});

describe("lane folding", () => {
  const fullLanesAt = (
    viewportWidth: number,
    besideStage: boolean,
    options: {
      needsHasCards?: boolean;
      lanesWithCards?: ReadonlyArray<BoardLane>;
      stageLane?: BoardLane | null;
      pickedLane?: BoardLane | null;
    } = {},
  ) =>
    [
      ...resolveFullBoardLanes({
        fit: countBoardLanesThatFit(
          resolveBoardWidth(viewportWidth, besideStage ? "beside" : "full"),
        ),
        // Lanes hold cards unless a test says which do; Needs you only when asked.
        lanesWithCards: new Set<BoardLane>(
          options.lanesWithCards ?? [
            "working",
            "unread",
            "done",
            ...(options.needsHasCards ? (["needs"] as const) : []),
          ],
        ),
        stageLane: options.stageLane ?? null,
        pickedLane: options.pickedLane ?? null,
      }),
    ].toSorted();

  it("gives the board about 40% of the window beside the stage, within its bounds", () => {
    expect(resolveBoardWidth(1500, "beside")).toBe(600);
    expect(resolveBoardWidth(900, "beside")).toBe(BOARD_STAGE_WIDTH.min);
    expect(resolveBoardWidth(2560, "beside")).toBe(BOARD_STAGE_WIDTH.max);
    expect(resolveBoardWidth(1280, "full")).toBe(1280);
  });

  it("keeps a dragged width beside the stage, within the board's minimum and the stage's room", () => {
    expect(resolveBoardWidth(1500, "beside", 800)).toBe(800);
    expect(resolveBoardWidth(1500, "beside", 300)).toBe(BOARD_STAGE_WIDTH.min);
    expect(resolveBoardWidth(1200, "beside", 1000)).toBe(720);
    expect(resolveBoardWidth(900, "beside", 800)).toBe(BOARD_STAGE_WIDTH.min);
  });

  it("slides the board over the work at 70% of the window, the whole window when narrow", () => {
    expect(resolveBoardWidth(1000, "flyout")).toBe(700);
    expect(resolveBoardWidth(2560, "flyout")).toBe(720);
    expect(resolveBoardWidth(800, "flyout")).toBe(800);
    expect(countBoardLanesThatFit(resolveBoardWidth(1440, "flyout"))).toBe(3);
  });

  it("shows every lane when the board fills a desktop window", () => {
    expect(countBoardLanesThatFit(1280)).toBe(4);
    expect(countBoardLanesThatFit(900)).toBe(4);
    expect(fullLanesAt(1440, false, { stageLane: "done" })).toEqual([
      "done",
      "needs",
      "unread",
      "working",
    ]);
  });

  it("folds lanes as the board narrows, keeping at least one", () => {
    expect(countBoardLanesThatFit(800)).toBe(3);
    expect(countBoardLanesThatFit(BOARD_STAGE_WIDTH.max)).toBe(2);
    expect(countBoardLanesThatFit(resolveBoardWidth(1440, "beside"))).toBe(2);
    expect(countBoardLanesThatFit(BOARD_STAGE_WIDTH.min)).toBe(1);
    expect(countBoardLanesThatFit(200)).toBe(1);
  });

  it("keeps Needs you open while it has cards, then the card on stage's lane", () => {
    expect(fullLanesAt(1440, true, { needsHasCards: true, stageLane: "done" })).toEqual([
      "done",
      "needs",
    ]);
    expect(fullLanesAt(900, true, { needsHasCards: true, stageLane: "done" })).toEqual(["needs"]);
    expect(fullLanesAt(900, true, { stageLane: "done" })).toEqual(["done"]);
  });

  it("opens Unread, then Working, then Done, and an empty Needs you last", () => {
    expect(fullLanesAt(1440, true)).toEqual(["unread", "working"]);
    expect(fullLanesAt(800, false)).toEqual(["done", "unread", "working"]);
    expect(fullLanesAt(1440, true, { stageLane: "unread" })).toEqual(["unread", "working"]);
  });

  it("folds empty lanes before lanes with cards", () => {
    // Three fit at 800px: an empty Unread folds before Done does.
    expect(fullLanesAt(800, false, { lanesWithCards: ["needs", "working", "done"] })).toEqual([
      "done",
      "needs",
      "working",
    ]);
    expect(fullLanesAt(1440, true, { lanesWithCards: ["done"] })).toEqual(["done", "unread"]);
    expect(fullLanesAt(900, true, { lanesWithCards: ["working"], stageLane: "unread" })).toEqual([
      "unread",
    ]);
  });

  it("swaps a picked lane in for the last open one, so exactly the lanes that fit show", () => {
    expect(fullLanesAt(900, true, { stageLane: "working", pickedLane: "unread" })).toEqual([
      "unread",
    ]);
    expect(
      fullLanesAt(1440, true, { needsHasCards: true, stageLane: "working", pickedLane: "done" }),
    ).toEqual(["done", "needs"]);
    expect(fullLanesAt(1440, true, { pickedLane: "unread" })).toEqual(["unread", "working"]);
  });
});

describe("resolveStripMarks", () => {
  const card = (id: string, lane: BoardLane, minute: number) => ({
    id,
    lane,
    activityAt: `2026-11-29T10:${String(minute).padStart(2, "0")}:00.000Z`,
  });
  const ids = (marks: ReadonlyArray<{ id: string }>) => marks.map((mark) => mark.id);

  it("keeps Needs you oldest first, then Unread newest first, and skips the other lanes", () => {
    const { marks, hidden } = resolveStripMarks(
      [
        card("unread-old", "unread", 1),
        card("needs-new", "needs", 9),
        card("working", "working", 5),
        card("unread-new", "unread", 8),
        card("needs-old", "needs", 2),
        card("done", "done", 7),
      ],
      { limit: 7, stage: null },
    );
    expect(ids(marks)).toEqual(["needs-old", "needs-new", "unread-new", "unread-old"]);
    expect(hidden).toBe(0);
  });

  it("gives the thread on stage a mark in any lane", () => {
    const done = card("done", "done", 7);
    const { marks } = resolveStripMarks([card("needs", "needs", 1), done], {
      limit: 7,
      stage: done,
    });
    expect(ids(marks)).toEqual(["needs", "done"]);
  });

  it("keeps the last place for +N when they do not fit, and the thread on stage in", () => {
    const cards = Array.from({ length: 9 }, (_, index) => card(`needs-${index}`, "needs", index));
    const stage = cards[8]!;
    const { marks, hidden } = resolveStripMarks(cards, { limit: 7, stage });
    expect(ids(marks)).toEqual(["needs-0", "needs-1", "needs-2", "needs-3", "needs-4", "needs-8"]);
    expect(hidden).toBe(3);
  });

  it("shows only +N when a short window has room for one", () => {
    const cards = [card("a", "needs", 1), card("b", "needs", 2)];
    expect(resolveStripMarks(cards, { limit: 1, stage: null })).toEqual({ marks: [], hidden: 2 });
  });
});

describe("resolveAttentionOrder", () => {
  const card = (id: string, lane: BoardLane, minute: number) => ({
    id,
    lane,
    activityAt: `2026-11-29T10:${String(minute).padStart(2, "0")}:00.000Z`,
  });

  it("walks Needs you oldest first, then Unread, Working and Done newest first", () => {
    const order = resolveAttentionOrder([
      card("done-old", "done", 1),
      card("working", "working", 4),
      card("needs-new", "needs", 9),
      card("unread", "unread", 3),
      card("done-new", "done", 8),
      card("needs-old", "needs", 2),
    ]);
    expect(order.map((entry) => entry.id)).toEqual([
      "needs-old",
      "needs-new",
      "unread",
      "working",
      "done-new",
      "done-old",
    ]);
  });
});

describe("resolveAdjacentInOrder", () => {
  const order = ["a", "b", "c"];

  it("steps one place and stops at either end", () => {
    expect(resolveAdjacentInOrder(order, "b", "next")).toBe("c");
    expect(resolveAdjacentInOrder(order, "b", "previous")).toBe("a");
    expect(resolveAdjacentInOrder(order, "c", "next")).toBeNull();
    expect(resolveAdjacentInOrder(order, "a", "previous")).toBeNull();
  });

  it("starts at the top or the bottom from something off the list", () => {
    expect(resolveAdjacentInOrder(order, null, "next")).toBe("a");
    expect(resolveAdjacentInOrder(order, "draft", "previous")).toBe("c");
    expect(resolveAdjacentInOrder([], null, "next")).toBeNull();
  });
});
