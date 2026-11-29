import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useState } from "react";
import { page, userEvent } from "vite-plus/test/browser";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import type { ThreadRouteTarget } from "../../threadRoutes";

const boardRender = vi.hoisted(() => vi.fn());

// The real board reads every thread shell; this stand-in shows what the stage hands it.
vi.mock(import("./ThreadBoardPage"), () => ({
  ThreadBoardPage: (props: { placement: string; stageCardKey: string | null; inert: boolean }) => {
    boardRender(props);
    return (
      <section
        aria-label="Board"
        data-placement={props.placement}
        data-stage-card={props.stageCardKey ?? ""}
        inert={props.inert}
      />
    );
  },
}));
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useProjects: (() => [{}]) as never,
}));

import { ThreadBoardStage } from "./ThreadBoardStage";

const threadPath = "/environment-1/thread-1";
const threadTarget = (): ThreadRouteTarget => ({
  kind: "server",
  threadRef: scopeThreadRef(EnvironmentId.make("environment-1"), ThreadId.make("thread-1")),
});

function Composer() {
  const [text, setText] = useState("");
  return (
    <textarea
      aria-label="Composer"
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  );
}

const board = () => page.getByRole("region", { name: "Board" }).element();
const pathname = (screen: { router: { state: { location: { pathname: string } } } | undefined }) =>
  screen.router?.state.location.pathname;

describe("ThreadBoardStage", () => {
  it("lets the board fill the window when nothing is on stage", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(
      <ThreadBoardStage target={null} modalOpen={false}>
        <p>Home</p>
      </ThreadBoardStage>,
    );
    expect(board().dataset.placement).toBe("full");
    expect(screen.container.querySelector("[data-board-stage]")?.className).toContain("hidden");
    expect(screen.getByRole("button", { name: /back to the board/i }).query()).toBeNull();
  });

  it("narrows the board beside a thread, rings its card and offers the way back", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(
      <ThreadBoardStage target={threadTarget()} modalOpen={false}>
        <Composer />
      </ThreadBoardStage>,
      { router: threadPath },
    );
    expect(board().dataset.placement).toBe("beside");
    expect(board().dataset.stageCard).toBe("environment-1:thread-1");

    await userEvent.click(screen.getByRole("button", { name: "Close, back to the board (Esc)" }));
    await vi.waitFor(() => expect(pathname(screen)).toBe("/"));
  });

  it("keeps the board alone, inert, behind Settings opened from it", async () => {
    await page.viewport(1280, 800);
    await using _screen = await render(
      <ThreadBoardStage target={null} modalOpen>
        {null}
      </ThreadBoardStage>,
      { router: "/settings/general" },
    );
    expect(board().dataset.placement).toBe("full");
    expect(board().hasAttribute("inert")).toBe(true);
  });

  it("shows the board or the stage on a narrow window, with a back arrow", async () => {
    await page.viewport(800, 800);
    await using screen = await render(
      <ThreadBoardStage target={threadTarget()} modalOpen={false}>
        <Composer />
      </ThreadBoardStage>,
      { router: threadPath },
    );
    expect(board().dataset.placement).toBe("hidden");
    await expect.element(screen.getByRole("button", { name: "Back to the board" })).toBeVisible();
  });

  it("leaves Esc to a focused field, and otherwise goes back to the board", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(
      <ThreadBoardStage target={threadTarget()} modalOpen={false}>
        <Composer />
      </ThreadBoardStage>,
      { router: threadPath },
    );
    await userEvent.click(screen.getByRole("textbox", { name: "Composer" }));
    await userEvent.keyboard("{Escape}");
    expect(pathname(screen)).toBe(threadPath);

    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(pathname(screen)).toBe("/"));
  });

  it("does not re-render the board while you type on the stage or the route re-renders", async () => {
    await page.viewport(1280, 800);
    await using screen = await render(
      <ThreadBoardStage target={threadTarget()} modalOpen={false}>
        <Composer />
      </ThreadBoardStage>,
      { router: threadPath },
    );
    const rendersBefore = boardRender.mock.calls.length;

    await userEvent.type(screen.getByRole("textbox", { name: "Composer" }), "hello");
    // The route hands over a new target object for the same thread on every render.
    await screen.rerender(
      <ThreadBoardStage target={threadTarget()} modalOpen={false}>
        <Composer />
      </ThreadBoardStage>,
    );
    expect(boardRender).toHaveBeenCalledTimes(rendersBefore);
  });
});
