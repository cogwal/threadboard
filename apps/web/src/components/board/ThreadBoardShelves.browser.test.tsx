// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

// The server holds `older` settled threads the client does not.
const server = vi.hoisted(() => ({
  older: 0,
  scopes: [] as unknown[],
  wanted: [] as number[],
}));

vi.mock(import("../../state/olderSettledShelf"), () => ({
  useOlderSettledShelf: ((input: { scopes: unknown; visibleCount: number }) => {
    server.scopes.push(input.scopes);
    return {
      visibleCount: input.visibleCount,
      isListed: () => true,
      unloadedCount: () => server.older,
      loading: false,
      failed: false,
      retry: () => {},
    };
  }) as never,
  useOlderSettledShelfGrowth: ((shelf: { visibleCount: number }) => {
    server.wanted.push(shelf.visibleCount);
  }) as never,
}));
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useServerConfigs: (() => new Map([["env", {}]])) as never,
}));
vi.mock(import("./ThreadBoardUtilities"), () => ({ useBoardPageLinks: () => [] }));
vi.mock(import("../ProjectFavicon"), () => ({ ProjectFavicon: (() => null) as never }));

import { ThreadBoardMenu, ThreadBoardShelves } from "./ThreadBoardShelves";

function thread(index: number, project = "alpha") {
  return {
    id: ThreadId.make(`t${index}`),
    environmentId: EnvironmentId.make("env"),
    projectId: ProjectId.make(project),
    title: `Settled ${index}`,
  } as never;
}

const settledRows = () =>
  [...document.querySelectorAll('[role="menuitem"]')]
    .map((item) => item.textContent)
    .filter((text) => text?.startsWith("Settled "));

function Board(props: { local: number; scope?: ReadonlySet<string>; compact?: boolean }) {
  const shelves = {
    snoozed: [],
    settled: Array.from({ length: props.local }, (_, index) => thread(index)),
    projectScope: props.scope ?? null,
    projectLabels: new Map(),
    onOpen: () => {},
  };
  return props.compact ? <ThreadBoardMenu {...shelves} /> : <ThreadBoardShelves {...shelves} />;
}

function freshServer(older: number): Disposable {
  server.older = older;
  server.scopes = [];
  server.wanted = [];
  return { [Symbol.dispose]: () => void (server.older = 0) };
}

describe("ThreadBoardShelves", () => {
  it("lists the latest ten settled threads and shows more without closing", async () => {
    using _server = freshServer(0);
    await using screen = await render(<Board local={40} />);
    await userEvent.click(screen.getByRole("button", { name: "Settled" }));
    await expect.poll(() => settledRows().length).toBe(10);

    await userEvent.click(page.getByRole("menuitem", { name: "Show 25 more" }));
    await expect.poll(() => settledRows().length).toBe(35);
    await userEvent.click(page.getByRole("menuitem", { name: "Show 5 more" }));
    await expect.poll(() => settledRows().length).toBe(40);
    expect(page.getByRole("menuitem", { name: /^Show/ }).query()).toBeNull();
    await expect.element(page.getByRole("menuitem", { name: "Search all threads" })).toBeVisible();
  });

  it("asks for older settled threads the client does not hold, from the first ten", async () => {
    using _server = freshServer(30);
    await using screen = await render(<Board local={2} />);
    await userEvent.click(screen.getByRole("button", { name: "Settled" }));
    await expect.poll(() => settledRows().length).toBe(2);
    expect(server.wanted.at(-1)).toBe(10);

    await userEvent.click(page.getByRole("menuitem", { name: "Show 25 more" }));
    expect(server.wanted.at(-1)).toBe(35);
  });

  it("says when a snoozed thread wakes and when a settled one was settled", async () => {
    using _server = freshServer(0);
    // This device's clock, like the labels.
    vi.setSystemTime(new Date(2026, 10, 25, 9, 0));
    using _clock = { [Symbol.dispose]: () => void vi.useRealTimers() };
    const at = (day: number, hour: number, minute = 0) =>
      new Date(2026, 10, day, hour, minute).toISOString();
    const row = (id: number, fields: object) => ({ ...(thread(id) as object), ...fields }) as never;
    await using screen = await render(
      <ThreadBoardShelves
        snoozed={[
          row(1, { snoozedUntil: at(25, 10) }),
          row(2, { snoozedUntil: at(28, 9) }),
          row(3, { snoozedUntil: "9999-12-31T23:59:59.000Z" }),
        ]}
        settled={[row(4, { settledAt: at(25, 6, 30) })]}
        projectScope={null}
        projectLabels={new Map()}
        onOpen={() => {}}
      />,
    );
    const rows = () =>
      [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent);
    await userEvent.click(screen.getByRole("button", { name: /^Snoozed/ }));
    // The clock today (or in the next hours), the weekday within a week.
    await expect.poll(() => rows()[0]).toMatch(/^Settled 1until \d{1,2}:\d{2}/);
    expect(rows()[1]).toMatch(/^Settled 2until [A-Z][a-z]{2}$/);
    expect(rows()[2]).toBe("Settled 3until you wake it");
    await userEvent.keyboard("{Escape}");

    await userEvent.click(screen.getByRole("button", { name: "Settled" }));
    await expect.poll(() => rows()[0]).toBe("Settled 42h ago");
  });

  it("starts over at ten the next time it opens", async () => {
    using _server = freshServer(0);
    await using screen = await render(<Board local={40} />);
    await userEvent.click(screen.getByRole("button", { name: "Settled" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Show 25 more" }));
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => settledRows().length).toBe(0);

    await userEvent.click(screen.getByRole("button", { name: "Settled" }));
    await expect.poll(() => settledRows().length).toBe(10);
  });

  it("pages only the filtered projects, in the narrow board's menu too", async () => {
    using _server = freshServer(0);
    await using screen = await render(<Board local={12} scope={new Set(["env:alpha"])} compact />);
    await userEvent.click(screen.getByRole("button", { name: "More" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Settled" }));
    await expect.poll(() => settledRows().length).toBe(10);
    expect(server.scopes.at(-1)).toEqual([{ environmentId: "env", projectIds: ["alpha"] }]);
    await userEvent.click(page.getByRole("menuitem", { name: "Show 2 more" }));
    await expect.poll(() => settledRows().length).toBe(12);
  });
});
