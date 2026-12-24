// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

const settings = vi.hoisted(() => ({ threadBoardEnabled: true }));

// The open thread, as the window title reads it.
vi.mock(import("../../state/threads"), async (original) => {
  const Atom = await import("effect/reactivity/Atom");
  const actual = await original();
  const shell = Atom.make({
    environmentId: "environment-1",
    projectId: "project-1",
    title: "Fix the parser",
    runtime: null,
  }).pipe(Atom.keepAlive);
  return {
    ...actual,
    environmentThreadShells: {
      ...actual.environmentThreadShells,
      quietThreadShellAtom: () => shell as never,
    },
  };
});
vi.mock(import("./ThreadBoardPage"), () => ({ ThreadBoardPage: (() => null) as never }));
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useProjects: (() => [{}]) as never,
}));
vi.mock(import("../../hooks/useSettings"), async (original) => ({
  ...(await original()),
  useClientSettings: ((select: (value: typeof settings) => unknown) => select(settings)) as never,
}));

import { startDocumentTitle } from "../../appInit";
import { ThreadBoardFrame } from "./ThreadBoardFrame";

describe("the window title with the board on", () => {
  it("names the thread on stage, and the app again on every way back to the board", async () => {
    await page.viewport(1280, 800);
    const root = createRootRoute({
      component: () => (
        <ThreadBoardFrame>
          <Outlet />
        </ThreadBoardFrame>
      ),
    });
    // The app's routes load asynchronously.
    const view = (path: string) =>
      createRoute({
        getParentRoute: () => root,
        path,
        beforeLoad: async () => {},
        component: () => null,
      });
    const router = createRouter({
      routeTree: root.addChildren([view("/"), view("/$environmentId/$threadId")]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    const before = document.title;
    using _title = { [Symbol.dispose]: () => void (document.title = before) };
    startDocumentTitle(router as never);
    await router.load();
    await using screen = await render(<RouterProvider router={router} />, { router: false });
    await vi.waitFor(() => expect(document.title).toContain("Threadboard"));
    const boardTitle = document.title;
    const openThread = async () => {
      await router.navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId: "environment-1", threadId: "thread-1" },
      });
      await vi.waitFor(() => expect(document.title).toContain("Fix the parser"));
    };

    await openThread();
    await userEvent.click(screen.getByRole("button", { name: "Close, back to the board (Esc)" }));
    await vi.waitFor(() => expect(document.title).toBe(boardTitle));

    await openThread();
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(document.title).toBe(boardTitle));

    await page.viewport(800, 800);
    await openThread();
    await userEvent.click(screen.getByRole("button", { name: "Back to the board" }));
    await vi.waitFor(() => expect(document.title).toBe(boardTitle));
  });
});
