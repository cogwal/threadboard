// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import type { BoardCard } from "./threadBoard.logic";

const shells = vi.hoisted(() => ({ list: [] as unknown[] }));

vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useQuietThreadShells: (() => shells.list) as never,
  useDelegatedUnderParent: (() => new Set<string>()) as never,
}));

import { useBoardThreads } from "./useBoardCards";

function shell(id: string, overrides: object = {}) {
  return {
    id: ThreadId.make(id),
    environmentId: EnvironmentId.make("env"),
    projectId: ProjectId.make("alpha"),
    title: `Thread ${id}`,
    archivedAt: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    settledOverride: null,
    snoozedUntil: null,
    pinnedAt: null,
    pullRequests: [],
    runtime: null,
    latestRun: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    updatedAt: "2026-11-29T10:00:00.000Z",
    ...overrides,
  };
}

describe("useBoardThreads", () => {
  it("keeps each card's object until its thread changes", async () => {
    const seen: ReadonlyArray<BoardCard>[] = [];
    function Cards(_props: { round: number }) {
      seen.push(useBoardThreads().cards);
      return null;
    }
    const [a, b] = [shell("a"), shell("b")];
    shells.list = [a, b];
    await using screen = await render(<Cards round={1} />);

    // The list changes whenever any thread does; the other threads keep their shells.
    shells.list = [a, shell("b", { hasPendingApprovals: true })];
    await screen.rerender(<Cards round={2} />);

    const [first, second] = [seen[0]!, seen.at(-1)!];
    expect(second[0]).toBe(first[0]);
    expect(second[1]).not.toBe(first[1]);
    expect(second[1]!.lane).toBe("needs");
  });
});
