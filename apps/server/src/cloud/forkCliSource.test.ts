// oxlint-disable t3code/no-mock-soup-in-tests -- Fork: written before upstream banned mocks in new tests.
// Fork-only (cogwal/threadboard). With nothing configured, no server or `t3` flow may fetch a
// release: upstream's default source is official T3 Code.
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { FORK_NO_CLI_MESSAGE } from "@t3tools/shared/forkCli";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Command from "effect/cli/Command";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import packageJson from "../../package.json" with { type: "json" };
import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import { updateCommand } from "../cli/update.ts";
import * as ServerConfig from "../config.ts";
import * as DesktopAppUpdate from "../desktopUpdate/DesktopAppUpdate.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as BootService from "./bootService.ts";
import { forkUpdateRefusal } from "./forkCliSource.ts";
import * as ServerSelfUpdate from "./selfUpdate.ts";
import * as ServiceLauncherClient from "./serviceLauncherClient.ts";
import { SERVICE_LAUNCHER_PROTOCOL } from "./serviceProtocol.ts";

const MIRROR = "https://mirror.example.com/t3";

const config = (env: Record<string, string>) =>
  ConfigProvider.layer(ConfigProvider.fromEnv({ env }));

/** Answers every request with 404 and records its URL. */
const recordingHttpClient = (urls: Array<string>) =>
  HttpClient.make((request) =>
    Effect.sync(() => {
      urls.push(request.url);
      return HttpClientResponse.fromWeb(request, new Response(null, { status: 404 }));
    }),
  );

/** Runs a remote update through the layer the server builds. */
const remoteUpdate = (env: Record<string, string>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-fork-self-update-" });
    const serverConfig = yield* ServerConfig.ServerConfig.pipe(
      Effect.provide(ServerConfig.layerTest(process.cwd(), baseDir)),
    );
    const urls: Array<string> = [];
    const handoffs: Array<string> = [];
    const error = yield* ServerSelfUpdate.ServerSelfUpdate.pipe(
      Effect.flatMap((selfUpdate) => selfUpdate.update({ targetVersion: "1.1.0" })),
      Effect.flip,
      Effect.provide(
        ServerSelfUpdate.layer.pipe(
          Layer.provide(
            Layer.mergeAll(
              ServerConfig.layer({ ...serverConfig, mode: "web" }),
              ServerSecretStore.layer.pipe(
                Layer.provide(ServerConfig.layer({ ...serverConfig, mode: "web" })),
                Layer.provide(NodeCrypto.layer),
              ),
              ManagedPolicy.layerTest(),
              Layer.succeed(HttpClient.HttpClient, recordingHttpClient(urls)),
              Layer.succeed(DesktopAppUpdate.DesktopAppUpdate, {
                available: false,
                run: () => Effect.die("unexpected desktop app update"),
                commit: () => Effect.die("unexpected desktop app update"),
              }),
              Layer.succeed(ServiceLauncherClient.ServiceLauncherClient, {
                managed: true,
                protocol: SERVICE_LAUNCHER_PROTOCOL,
                requestUpdate: () =>
                  Effect.sync(() => {
                    handoffs.push("requested");
                    return "update-id";
                  }),
                prepareTrial: () => Effect.undefined,
              }),
              Layer.succeed(HostProcess.Platform, "darwin"),
              Layer.succeed(HostProcess.Architecture, "arm64"),
              config(env),
            ),
          ),
        ),
      ),
    );
    return { error, urls, handoffs };
  });

/** Runs the real `t3 update` command with `fetch` recorded. */
const t3Update = (args: ReadonlyArray<string>, env: Record<string, string>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const baseDir = yield* fs.makeTempDirectoryScoped({ prefix: "t3-fork-update-" });
    const urls: Array<string> = [];
    const fetch: typeof globalThis.fetch = async (input) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(null, { status: 404 });
    };
    const error = yield* Command.runWith(updateCommand, { version: packageJson.version })([
      ...args,
      "--base-dir",
      baseDir,
    ]).pipe(
      Effect.flip,
      Effect.provide(Layer.merge(FetchHttpClient.layer, NodeCrypto.layer)),
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      Effect.provide(config({ HOME: baseDir, ...env })),
    );
    return { message: String(error.message), urls };
  });

it.layer(Layer.mergeAll(NodeServices.layer, NetService.layer))("fork downloads", (it) => {
  it.effect("refuses a remote server update without fetching a release", () =>
    Effect.gen(function* () {
      const { error, urls, handoffs } = yield* remoteUpdate({});
      assert.equal(error.reason, FORK_NO_CLI_MESSAGE);
      assert.deepEqual(urls, []);
      assert.deepEqual(handoffs, []);
    }),
  );

  it.effect("treats a blank release mirror as none, which upstream reads as its own", () =>
    Effect.gen(function* () {
      const { error, urls } = yield* remoteUpdate({ T3CODE_RELEASE_BASE_URL: "  " });
      assert.equal(error.reason, FORK_NO_CLI_MESSAGE);
      assert.deepEqual(urls, []);
    }),
  );

  it.effect("updates a server from a configured release mirror only", () =>
    Effect.gen(function* () {
      const { urls } = yield* remoteUpdate({ T3CODE_RELEASE_BASE_URL: MIRROR });
      assert.deepEqual(urls, [`${MIRROR}/v1.1.0/SHA256SUMS`]);
    }),
  );

  it.effect("`t3 update` refuses without looking up or downloading a release", () =>
    Effect.gen(function* () {
      for (const args of [[], ["1.2.3"], ["--channel", "nightly"]]) {
        assert.deepEqual(yield* t3Update(args, {}), { message: FORK_NO_CLI_MESSAGE, urls: [] });
      }
    }),
  );

  it.effect("`t3 update` never lists upstream's releases to pick a mirror's version", () =>
    Effect.gen(function* () {
      const { message, urls } = yield* t3Update([], { T3CODE_RELEASE_BASE_URL: MIRROR });
      assert.include(message, "t3 update <version>");
      assert.deepEqual(urls, []);
      const named = yield* forkUpdateRefusal("1.2.3").pipe(
        Effect.provide(
          Layer.merge(ManagedPolicy.layerTest(), config({ T3CODE_RELEASE_BASE_URL: MIRROR })),
        ),
      );
      assert.isUndefined(named);
    }),
  );

  // `t3 service install`, `t3 up` and `t3 service update` all install through this.
  it.effect("installs no background service when its runtime would have to be downloaded", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped({ prefix: "t3-fork-service-" });
      const baseDir = path.join(home, ".t3");
      const urls: Array<string> = [];
      const commands: Array<string> = [];
      const error = yield* BootService.make({
        baseDir,
        logsDir: path.join(baseDir, "userdata", "logs"),
        cliVersion: "1.2.3",
        host: { execPath: "/usr/bin/t3" },
      }).pipe(
        Effect.flatMap((service) => service.install()),
        Effect.flip,
        Effect.provide(
          Layer.mergeAll(
            Layer.succeed(HttpClient.HttpClient, recordingHttpClient(urls)),
            Layer.mock(ProcessRunner.ProcessRunner, {
              run: (request) =>
                Effect.sync(() => commands.push(request.command)).pipe(
                  Effect.andThen(Effect.die("the service manager must not be touched")),
                ),
            }),
            Layer.succeed(HostProcess.Platform, "darwin"),
            Layer.succeed(HostProcess.Architecture, "arm64"),
            Layer.succeed(HostProcess.UserId, 501),
            config({ HOME: home }),
          ),
        ),
      );
      assert.equal(error._tag, "BootServiceDownloadRefusedError");
      assert.include(error.message, "doesn't publish a CLI");
      assert.deepEqual(urls, []);
      assert.deepEqual(commands, []);
    }),
  );
});
