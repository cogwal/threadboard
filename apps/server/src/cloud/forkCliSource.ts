// Fork-only (cogwal/threadboard). Keeps the server and `t3` from downloading official T3 Code.
import { ServerSelfUpdateError } from "@t3tools/contracts/server";
import { CLI_RELEASE_BASE_URL_ENV } from "@t3tools/shared/cliRelease";
import { FORK_NO_CLI_MESSAGE, FORK_PUBLISHES_CLI } from "@t3tools/shared/forkCli";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { managedUpdateMirror } from "../policy/managedUpdates.ts";
import type * as ServerSelfUpdate from "./selfUpdate.ts";

// Upstream falls back to its own releases for a blank mirror, so blank configures nothing.
const configuredReleaseBaseUrl = Config.String(CLI_RELEASE_BASE_URL_ENV).pipe(
  Config.option,
  Effect.map(Option.filter((url) => url.trim() !== "")),
);

const policyMirror = ManagedPolicy.ManagedPolicy.pipe(
  Effect.map((policy) => managedUpdateMirror(policy.document)),
);

/** A remote update downloads its target, so without a release source it is refused. */
export const forkSelfUpdate = Effect.fn("cloud.fork_self_update")(function* (
  service: ServerSelfUpdate.ServerSelfUpdate["Service"],
) {
  const serverConfig = yield* ServerConfig.ServerConfig;
  if (
    FORK_PUBLISHES_CLI ||
    // The desktop app updates itself, from its own feed.
    serverConfig.mode === "desktop" ||
    (yield* policyMirror) !== undefined ||
    Option.isSome(yield* configuredReleaseBaseUrl)
  ) {
    return service;
  }
  return {
    ...service,
    update: () => Effect.fail(new ServerSelfUpdateError({ reason: FORK_NO_CLI_MESSAGE })),
  } satisfies ServerSelfUpdate.ServerSelfUpdate["Service"];
});

/**
 * Why `t3 update` cannot run, or undefined. Without a policy mirror it picks the newest version
 * from upstream's release list, so a configured mirror URL also needs the version named.
 */
export const forkUpdateRefusal = Effect.fn("cli.fork_update_refusal")(function* (
  requestedVersion: string | undefined,
) {
  if (FORK_PUBLISHES_CLI || (yield* policyMirror) !== undefined) return undefined;
  if (Option.isNone(yield* configuredReleaseBaseUrl)) return FORK_NO_CLI_MESSAGE;
  return requestedVersion === undefined
    ? `Name the version to install from ${CLI_RELEASE_BASE_URL_ENV}: \`t3 update <version>\`.`
    : undefined;
});

/** Why the background service cannot download its runtime, or undefined. */
export const forkRuntimeDownloadRefusal = (releaseBaseUrl: string | undefined) =>
  FORK_PUBLISHES_CLI || (releaseBaseUrl?.trim() ?? "") !== ""
    ? undefined
    : `Threadboard doesn't publish a CLI, so there is no t3 runtime to download for the background service. Install the latest release from github.com/cogwal/threadboard/releases instead.`;
