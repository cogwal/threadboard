// Fork-only (cogwal/threadboard). Runs the real SSH scripts the packaged desktop app sends, in a
// throwaway home with `curl` and `wget` recorded.
// oxlint-disable effecttsgo/node-builtin-import -- Runs the generated shell scripts.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import { CLI_RELEASE_BASE_URL_ENV } from "@t3tools/shared/cliRelease";
import { FORK_RELEASES_URL } from "@t3tools/shared/forkCli";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as SshTunnel from "@t3tools/ssh/tunnel";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as DesktopConfig from "../app/DesktopConfig.ts";
import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import { resolveDesktopSshCliRunner } from "./DesktopSshEnvironment.ts";

const VERSION = "0.1.13-fork.20261129.1";
const windowsHost = HostProcess.Platform.defaultValue() === "win32";

const packagedEnvironment = DesktopEnvironment.DesktopEnvironment.pipe(
  Effect.provide(
    DesktopEnvironment.layer({
      dirname: "/Applications/Threadboard.app/Contents/Resources/app.asar/dist-electron",
      homeDirectory: "/Users/alice",
      platform: "darwin",
      processArch: "arm64",
      appVersion: VERSION,
      appPath: "/Applications/Threadboard.app/Contents/Resources/app.asar",
      isPackaged: true,
      resourcesPath: "/Applications/Threadboard.app/Contents/Resources",
      runningUnderArm64Translation: false,
    }).pipe(Layer.provide(Layer.mergeAll(NodeServices.layer, DesktopConfig.layerTest({})))),
  ),
);

/** A remote host: its own HOME, a supported `uname`, and downloaders that only take notes. */
function remoteHost() {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-fork-ssh-"));
  const bin = NodePath.join(root, "bin");
  const home = NodePath.join(root, "home");
  const downloads = NodePath.join(root, "downloads");
  NodeFS.mkdirSync(bin);
  NodeFS.mkdirSync(home);
  const tool = (name: string, body: string) =>
    NodeFS.writeFileSync(NodePath.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  tool("uname", 'case "$1" in -s) echo Linux ;; -m) echo x86_64 ;; esac');
  tool("curl", `echo "$@" >> '${downloads}'; exit 6`);
  tool("wget", `echo "$@" >> '${downloads}'; exit 6`);
  return {
    tool,
    run: (script: string, args: ReadonlyArray<string>) => {
      const file = NodePath.join(root, "script.sh");
      NodeFS.writeFileSync(file, script);
      return NodeChildProcess.spawnSync("sh", [file, ...args], {
        encoding: "utf8",
        // No inherited PATH entry could hold a real `t3`.
        env: { HOME: home, PATH: `${bin}:/usr/bin:/bin` },
      });
    },
    downloads: () => (NodeFS.existsSync(downloads) ? NodeFS.readFileSync(downloads, "utf8") : ""),
    [Symbol.dispose]: () => NodeFS.rmSync(root, { recursive: true, force: true }),
  };
}

describe.skipIf(windowsHost)("fork SSH launch", () => {
  it.effect("never downloads a server onto a host, and says why", () =>
    Effect.gen(function* () {
      const runner = resolveDesktopSshCliRunner(yield* packagedEnvironment, {});
      for (const [script, args] of [
        [SshTunnel.buildRemoteLaunchScript(runner), ["test-state"]],
        [SshTunnel.buildRemoteT3RunnerScript(runner), ["--version"]],
      ] as const) {
        using host = remoteHost();
        const result = host.run(script, args);

        assert.notEqual(result.status, 0);
        assert.include(result.stderr, `Remote host has no t3 ${VERSION}.`);
        assert.include(result.stderr, "pairing link");
        assert.include(result.stderr, FORK_RELEASES_URL);
        assert.equal(host.downloads(), "");
      }
    }),
  );

  it.effect("still runs a matching t3 the host already has", () =>
    Effect.gen(function* () {
      const runner = resolveDesktopSshCliRunner(yield* packagedEnvironment, {});
      using host = remoteHost();
      host.tool("t3", `[ "$1" = --version ] && echo 't3 v${VERSION}' || echo "ran $*"`);

      const result = host.run(SshTunnel.buildRemoteT3RunnerScript(runner), ["serve"]);

      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), "ran serve");
      assert.equal(host.downloads(), "");
    }),
  );

  it.effect("downloads from a configured release mirror only", () =>
    Effect.gen(function* () {
      const runner = resolveDesktopSshCliRunner(yield* packagedEnvironment, {
        [CLI_RELEASE_BASE_URL_ENV]: "https://mirror.example.com/t3",
      });
      using host = remoteHost();

      host.run(SshTunnel.buildRemoteT3RunnerScript(runner), ["--version"]);

      assert.include(host.downloads(), `https://mirror.example.com/t3/v${VERSION}/SHA256SUMS`);
      assert.notInclude(host.downloads(), "github.com");
    }),
  );
});
