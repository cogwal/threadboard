// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
// Fork-only (cogwal/threadboard). With the shipped switch, no surface asks a server to install a
// release or tells the user to install official T3 Code.
import { RegistryContext } from "@effect/atom-react";
import { type AuthSessionState } from "@t3tools/contracts/auth";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { FORK_RELEASES_URL } from "@t3tools/shared/forkCli";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { act, render } from "../../test/render";

const testState = vi.hoisted(() => ({
  command: vi.fn(),
  sessionAtom: null as unknown,
  environments: [] as ReadonlyArray<unknown>,
  sessionStatesAtom: null as unknown,
  updateStatesAtom: null as unknown,
}));

vi.mock(import("~/state/session"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    environmentSession: {
      ...actual.environmentSession,
      sessionStateAtom: (() => testState.sessionAtom) as never,
    },
    environmentSessionStatesAtom: (() => testState.sessionStatesAtom) as never,
  };
});
vi.mock(import("~/state/server"), async (original) => ({
  ...(await original()),
  environmentUpdateStatesAtom: (() => testState.updateStatesAtom) as never,
}));
vi.mock(import("~/state/environments"), async (original) => ({
  ...(await original()),
  useEnvironments: (() => ({ environments: testState.environments })) as never,
}));
vi.mock(import("./ProviderUpdatesAction"), async (original) => ({
  ...(await original()),
  useProviderUpdates: (() => ({ machines: [], updateAll: async () => [] })) as never,
}));
vi.mock(import("~/state/entities"), async (original) => ({
  ...(await original()),
  useServerConfigs: (() => new Map()) as never,
}));
vi.mock(import("~/state/use-atom-command"), async (original) => ({
  ...(await original()),
  useAtomCommand: (() => testState.command) as never,
}));

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { mSource } from "gt-react";
import { forkServerUpdatePlan } from "./forkCliNotices";
import { InstallT3Commands } from "./InstallT3Commands";
import {
  OutdatedServerUpdateAction,
  ServerUpdateAction,
  ServerUpdatesAction,
  type ServerUpdateOutcome,
  type ServerUpdateTarget,
  useServerUpdate,
} from "./ServerUpdateAction";
import { useUpdateEverything } from "./sidebar/useUpdateEverything";

const target: ServerUpdateTarget = {
  environmentId: EnvironmentId.make("env-fork"),
  serverLabel: "Laptop",
  selfUpdate: "boot-service",
  targetVersion: "0.0.31",
};

function renderSignedIn(element: ReactNode) {
  testState.command.mockReset();
  testState.sessionAtom = Atom.make(
    AsyncResult.success({
      authenticated: true,
      scopes: ["environment:maintain"],
      auth: {
        policy: "remote-reachable",
        bootstrapMethods: ["one-time-token"],
        sessionMethods: ["bearer-access-token"],
        sessionCookieName: "t3_session",
        serverUpdateScope: "environment:maintain",
      },
    } satisfies AuthSessionState),
  );
  return render(
    <RegistryContext.Provider value={appAtomRegistry}>{element}</RegistryContext.Provider>,
  );
}

describe("server update prompts", () => {
  it.each([
    { name: "a server that updates itself", selfUpdate: "boot-service" },
    { name: "a desktop server", selfUpdate: "desktop-managed" },
    // Upstream offers to copy `npx t3@<version>` here.
    { name: "a server updated by hand", selfUpdate: null },
  ] as const)("links to the fork's releases for $name", async ({ selfUpdate }) => {
    await using screen = await renderSignedIn(
      <ServerUpdateAction {...target} selfUpdate={selfUpdate} desktopAppUpdate />,
    );

    await expect
      .element(screen.getByText("Get latest release"))
      .toHaveAttribute("href", FORK_RELEASES_URL);
    expect(screen.container.querySelector("button")).toBeNull();
    expect(screen.container.textContent).toBe("Get latest release");
  });

  it("links to the fork's releases from the icon and the outdated-host action", async () => {
    await using screen = await renderSignedIn(
      <>
        <ServerUpdateAction {...target} appearance="icon" />
        <OutdatedServerUpdateAction {...target} fromVersion="0.0.30" switchedOn />
      </>,
    );

    const links = [...screen.container.querySelectorAll("a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      FORK_RELEASES_URL,
      FORK_RELEASES_URL,
    ]);
    expect(links[0]!.getAttribute("aria-label")).toContain("Laptop");
    expect(screen.container.querySelector("button")).toBeNull();
  });

  it("offers no update of all servers", async () => {
    await using screen = await renderSignedIn(<ServerUpdatesAction targets={[target]} />);
    expect(screen.container.textContent).toBe("");
  });

  it("sends no update request, whoever asks", async () => {
    let update: ReturnType<typeof useServerUpdate> | undefined;
    function Caller() {
      update = useServerUpdate();
      return null;
    }
    await using _screen = await renderSignedIn(<Caller />);

    let outcome: ServerUpdateOutcome | undefined;
    await act(async () => {
      outcome = await update!(target, { quiet: true });
    });

    expect(outcome).toMatchObject({
      status: "failed",
      message: expect.stringContaining("github.com/cogwal/threadboard/releases"),
    });
    expect(testState.command).not.toHaveBeenCalled();
  });

  it("lists every outdated server as skipped in an update run", () => {
    const plan = forkServerUpdatePlan(
      {
        targets: [target],
        skipped: [
          { environmentId: EnvironmentId.make("env-off"), label: "Office", reason: "turned off" },
        ],
      },
      mSource,
    );
    expect(plan.targets).toEqual([]);
    expect(plan.skipped.map(({ label, reason }) => [label, reason])).toEqual([
      ["Office", "turned off"],
      ["Laptop", "install the latest Threadboard release there"],
    ]);
  });

  // The sidebar's update pill and its "Update everything" dialog both run through this hook.
  it("updates no server from an update run", async () => {
    testState.environments = [
      {
        environmentId: target.environmentId,
        label: "Laptop",
        serverConfig: {
          environment: {
            serverVersion: "0.0.30",
            capabilities: { serverSelfUpdate: "boot-service" },
          },
          settings: { continueThreadsAfterServerUpdate: false },
        },
        connection: { phase: "connected", error: null },
        entry: { enabled: true, target: { _tag: "BearerConnectionTarget" } },
      },
    ];
    testState.sessionStatesAtom = Atom.make([
      AsyncResult.success({
        authenticated: true,
        scopes: ["environment:maintain"],
        auth: { serverUpdateScope: "environment:maintain" },
      }),
    ]);
    testState.updateStatesAtom = Atom.make([{ status: "idle" }]);
    let everything: ReturnType<typeof useUpdateEverything> | undefined;
    function Caller() {
      everything = useUpdateEverything("99.0.0");
      return null;
    }
    await using _screen = await renderSignedIn(<Caller />);

    expect(everything!.rows).toContainEqual(
      expect.objectContaining({
        label: "Laptop",
        skipped: "install the latest Threadboard release there",
      }),
    );
    await act(() => everything!.run({}));
    expect(testState.command).not.toHaveBeenCalled();
  });

  it("sets up another computer without upstream's install scripts", async () => {
    await using screen = await render(<InstallT3Commands command="t3 pair" />);

    expect(screen.container.textContent).not.toContain("t3.codes");
    expect(screen.container.textContent).toContain("t3 pair");
    await expect.element(screen.getByRole("link")).toHaveAttribute("href", FORK_RELEASES_URL);
  });
});
