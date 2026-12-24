// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
// Fork-only (cogwal/threadboard). Upstream's outdated-server section looks up official T3 Code
// releases and asks the host to install one.
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { FORK_RELEASES_URL } from "@t3tools/shared/forkCli";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

const { Children, mocks } = vi.hoisted(() => ({
  Children: ({ children }: { children?: ReactNode }) => children,
  mocks: {
    startCheck: vi.fn(),
    command: vi.fn(),
    openUrl: vi.fn(),
    rows: [] as Array<{ readonly label: string; readonly onPress: () => void }>,
  },
}));
vi.mock("react-native", () => ({ View: Children }));
vi.mock("@effect/atom-react", () => ({
  useAtom: () => [AsyncResult.initial(), mocks.startCheck],
  useAtomValue: () => ({ status: "idle" }),
}));
vi.mock("../../components/ui/AppText", () => ({ AppText: Children }));
vi.mock("../../components/ui/Dialog", () => ({ alert: vi.fn() }));
vi.mock("../../components/ui/ListActionRow", () => ({
  ListActionRow: (row: (typeof mocks.rows)[number]) => {
    mocks.rows.push(row);
    return null;
  },
}));
vi.mock("./components/SettingsSection", () => ({ SettingsSection: Children }));
vi.mock("../../lib/openExternalUrl", () => ({ tryOpenExternalUrl: mocks.openUrl }));
vi.mock("../../state/server", () => ({
  describeOutdatedServer: {},
  updateOutdatedServer: {},
  serverEnvironment: { updateStateAtom: () => null },
}));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => mocks.command }));
vi.mock("./environmentUpdateCheck", () => ({
  environmentReleaseCheckAtom: () => null,
  releaseCheckError: () => null,
  releaseCheckValue: () => null,
}));

import { OutdatedServerUpdateSection } from "./OutdatedServerUpdateSection";

describe("outdated server section", () => {
  it("only links to the fork's releases", () => {
    renderToStaticMarkup(
      <OutdatedServerUpdateSection environmentId={EnvironmentId.make("env")} label="Laptop" />,
    );

    expect(mocks.rows.map((row) => row.label)).toEqual(["Open releases"]);
    mocks.rows[0]!.onPress();

    expect(mocks.openUrl).toHaveBeenCalledWith(FORK_RELEASES_URL);
    expect(mocks.startCheck).not.toHaveBeenCalled();
    expect(mocks.command).not.toHaveBeenCalled();
  });
});
