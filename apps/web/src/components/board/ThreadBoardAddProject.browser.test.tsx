// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
import { createMemoryHistory } from "@tanstack/react-router";
import { ORCHESTRATION_V2_WS_METHODS, ProjectId } from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
// The draft route loads ChatView lazily; importing it here keeps its first transform out of the test's timeout.
import "~/components/ChatView";
import { useComposerDraftStore } from "~/composerDraftStore";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import { resolveThreadRouteTarget } from "~/threadRoutes";
import {
  answerRpc,
  installFakeEnvironment,
  threadWithHistory,
  type FakeDriver,
} from "../../../test/fakeEnvironment";
import { render } from "../../../test/render";

// The socket is the only fake layer.
vi.mock(
  "../../../../../packages/client-runtime/src/connection/driver.ts",
  async (importOriginal) => {
    const [actual, { fakeDriver }, Layer] = await Promise.all([
      importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
      import("../../../test/fakeEnvironment"),
      import("effect/Layer"),
    ]);
    return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
  },
);

vi.mock(import("~/rpc/requestLatencyState"), async (original) => ({
  ...(await original()),
  trackRpcRequestSent: () => {},
}));

const FRESH = ProjectId.make("project-fresh");

// Its own file, one walk: the app's shell subscription outlives a test.
it("New thread's menu offers adding a project, and a draft keeps its project's swimlane on the board", async () => {
  await page.viewport(1440, 900);
  const thread = threadWithHistory("board-one", 1);
  using _environment = installFakeEnvironment([thread], {
    acceptCommands: true,
    extraProjects: [{ id: FRESH, title: "fresh" }],
  });
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
    threadBoardEnabled: true,
  });
  // New threads start with a launch; held, so the draft stays put.
  using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, () => Effect.never);
  const router = getRouter(createMemoryHistory({ initialEntries: ["/"] }));
  await router.load();
  await using _app = await render(<AppRoot router={router} />, {
    // AppRoot brings its own router.
    router: false,
  });
  await expect.element(page.getByRole("button", { name: `Open ${thread.title}` })).toBeVisible();

  const stageProject = () => {
    const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
    if (target?.kind !== "draft") return null;
    return useComposerDraftStore.getState().getDraftSession(target.draftId)?.projectId ?? null;
  };
  const freshRow = () => {
    const row = document.querySelector('section[aria-label="fresh"]');
    if (row === null) return null;
    return row.hasAttribute("data-board-idle-project") ? "idle" : "swimlane";
  };

  // A project without threads is a thin row, not a swimlane.
  await vi.waitFor(() => expect(freshRow()).toBe("idle"));

  // The menu beside New thread is the palette's "New thread in…", adding a project first.
  await userEvent.click(page.getByRole("button", { name: "New thread in...", exact: true }));
  await expect.element(page.getByPlaceholder("Search...")).toHaveFocus();
  // The fake server has no projects folder, so there is no "New project" row before it.
  await expect.element(page.getByRole("option").first()).toHaveTextContent("Add project");
  await userEvent.click(page.getByRole("option", { name: /^fresh/ }));
  await vi.waitFor(() => expect(stageProject()).toBe(FRESH));

  // The empty draft keeps its project's swimlane, so it is clear where it lands.
  await vi.waitFor(() => expect(freshRow()).toBe("swimlane"));

  // The draft's own picker offers adding a project first.
  const trigger = document.querySelector<HTMLElement>("[data-draft-project-trigger]");
  if (!trigger) throw new Error("The draft project picker did not render.");
  await userEvent.click(page.elementLocator(trigger));
  await expect.element(page.getByRole("option").first()).toHaveTextContent("Add project");
  await userEvent.keyboard("{Escape}");

  // Leaving the empty draft turns the swimlane back into a thin row.
  await userEvent.click(page.getByRole("button", { name: "Close, back to the board (Esc)" }));
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
  await vi.waitFor(() => expect(freshRow()).toBe("idle"));
});
