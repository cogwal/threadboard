// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
import { createMemoryHistory } from "@tanstack/react-router";
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { ORCHESTRATION_V2_WS_METHODS, ProjectId, WS_METHODS } from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { AppRoot } from "~/AppRoot";
// The draft route loads ChatView lazily; importing it here keeps its first transform out of the test's timeout.
import "~/components/ChatView";
import { useComposerDraftStore } from "~/composerDraftStore";
import { LAST_USED_PROJECT_STORAGE_KEY } from "~/hooks/useHandleNewThread";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import { resolveThreadRouteTarget } from "~/threadRoutes";
import {
  answerRpc,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  PROJECT_ID,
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

const ALPHA = ProjectId.make("project-alpha");
const BETA = ProjectId.make("project-beta");

// Its own file, one walk: the app's shell subscription outlives a test.
it("New thread, N, ⌘N and a swimlane's + open a draft on the stage in the right project, which the draft can change", async () => {
  await page.viewport(1440, 900);
  const thread = threadWithHistory("board-one", 1);
  using _environment = installFakeEnvironment([thread], {
    acceptCommands: true,
    extraProjects: [
      { id: ALPHA, title: "alpha" },
      { id: BETA, title: "beta" },
    ],
  });
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
    threadBoardEnabled: true,
  });
  localStorage.setItem(
    LAST_USED_PROJECT_STORAGE_KEY,
    JSON.stringify(scopedProjectKey(scopeProjectRef(ENVIRONMENT_ID, ALPHA))),
  );
  using _lastUsed = {
    [Symbol.dispose]: () => localStorage.removeItem(LAST_USED_PROJECT_STORAGE_KEY),
  };
  // New threads start with a launch; held, so the draft stays put.
  const launches: unknown[] = [];
  using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input) => {
    launches.push(input);
    return Effect.never;
  });
  // A moved draft's first send waits for the new project's t3.json: none here.
  using _projectFile = answerRpc(WS_METHODS.projectsReadFile, () =>
    Effect.succeed({
      relativePath: "t3.json",
      contents: "",
      byteLength: 0,
      truncated: false,
      exists: false,
    }),
  );
  const router = getRouter(createMemoryHistory({ initialEntries: ["/"] }));
  await router.load();
  await using _app = await render(<AppRoot router={router} />, {
    // AppRoot brings its own router.
    router: false,
  });
  const card = page.getByRole("button", { name: `Open ${thread.title}` });
  await expect.element(card).toBeVisible();

  const stageProject = () => {
    const target = resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {});
    if (target?.kind !== "draft") return null;
    return useComposerDraftStore.getState().getDraftSession(target.draftId)?.projectId ?? null;
  };
  const blur = () => (document.activeElement as HTMLElement | null)?.blur();

  // From the full board: straight to a draft in the last project used, no project picker.
  await userEvent.click(page.getByRole("button", { name: "New thread", exact: true }));
  await vi.waitFor(() => expect(stageProject()).toBe(ALPHA));
  expect(page.getByRole("dialog").query()).toBeNull();

  // N while typing is a letter in the composer.
  const editor = page.getByTestId("composer-editor");
  await userEvent.click(editor);
  await userEvent.keyboard("n");
  expect(stageProject()).toBe(ALPHA);
  await expect.element(editor).toHaveTextContent("n");

  // The draft's own project picker moves it, text and all, before it is sent.
  await userEvent.keyboard("ew thread for beta");
  const trigger = document.querySelector<HTMLElement>("[data-draft-project-trigger]");
  if (!trigger) throw new Error("The draft project picker did not render.");
  await userEvent.click(page.elementLocator(trigger));
  await userEvent.click(page.getByRole("option", { name: "beta" }));
  await vi.waitFor(() => expect(stageProject()).toBe(BETA));
  await expect.element(editor).toHaveTextContent("new thread for beta");
  await userEvent.click(editor);
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(JSON.stringify(launches)).toContain(BETA));

  // N from a thread opens a draft in that thread's project.
  await userEvent.click(card);
  await vi.waitFor(() =>
    expect(router.state.location.pathname).toBe(`/${ENVIRONMENT_ID}/${thread.id}`),
  );
  // Opening a thread focuses its composer, where N is a letter; from the transcript it is N.
  await vi.waitFor(() =>
    expect(document.activeElement?.getAttribute("data-testid")).toBe("composer-editor"),
  );
  blur();
  await userEvent.keyboard("n");
  await vi.waitFor(() => expect(stageProject()).toBe(PROJECT_ID));

  // A swimlane's + starts in its project.
  await userEvent.click(page.getByRole("button", { name: "Close, back to the board (Esc)" }));
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
  const plus = page.getByRole("button", { name: "New thread in render" });
  await userEvent.hover(page.getByRole("region", { name: "render" }));
  await userEvent.click(plus);
  await vi.waitFor(() => expect(stageProject()).toBe(PROJECT_ID));

  // Upstream's new-thread shortcut does the same instead of asking for a project first.
  await router.navigate({ to: "/" });
  await vi.waitFor(() => expect(router.state.location.pathname).toBe("/"));
  blur();
  const mod = navigator.platform.includes("Mac") ? "Meta" : "Control";
  await userEvent.keyboard(`{${mod}>}n{/${mod}}`);
  await vi.waitFor(() => expect(stageProject()).toBe(PROJECT_ID));
  expect(page.getByRole("dialog").query()).toBeNull();
});
